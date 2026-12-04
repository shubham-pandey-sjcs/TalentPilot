import os
import hashlib
import re
from uuid import uuid4
import psycopg
from psycopg.rows import dict_row

def connect():
    return psycopg.connect(os.getenv("DATABASE_URL", "postgresql://talentpilot:talentpilot_dev@localhost:5433/talentpilot"), row_factory=dict_row)

def setup():
    with connect() as conn:
        conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
        conn.execute("""CREATE TABLE IF NOT EXISTS candidates (
            id UUID PRIMARY KEY, name TEXT NOT NULL, filename TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now())""")
        conn.execute("""CREATE TABLE IF NOT EXISTS resume_chunks (
            id UUID PRIMARY KEY, candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
            page_number INTEGER NOT NULL, chunk_index INTEGER NOT NULL,
            content TEXT NOT NULL, embedding vector(768) NOT NULL)""")
        conn.execute("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'new'")
        conn.execute("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now()")
        conn.execute("ALTER TABLE candidates ADD CONSTRAINT candidates_status_valid CHECK (status IN ('new','under_review','selected'))" if not conn.execute("SELECT 1 FROM pg_constraint WHERE conname='candidates_status_valid'").fetchone() else "SELECT 1")
        conn.execute("ALTER TABLE candidates ADD COLUMN IF NOT EXISTS resume_sha256 TEXT")
        # Existing data may contain duplicate names; enforce uniqueness for all new uploads
        # with an advisory transaction lock and explicit checks (no destructive migration).
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS candidates_resume_sha256_unique ON candidates(resume_sha256) WHERE resume_sha256 IS NOT NULL")
        conn.execute("CREATE INDEX IF NOT EXISTS resume_chunks_candidate_idx ON resume_chunks(candidate_id)")

def save_resume(name: str, filename: str, pages: list[tuple[int, str]], embed_fn, resume_sha256: str | None = None):
    # Reject existing candidates before any expensive embedding/API calls.
    # Name is intentionally a strict identity check for this recruiting workflow.
    normalized=' '.join(name.casefold().split())
    with connect() as conn:
        conn.execute('SELECT pg_advisory_xact_lock(hashtext(%s))',(normalized,))
        match=conn.execute("SELECT id::text AS id,name FROM candidates WHERE lower(regexp_replace(trim(name),'\\s+',' ','g'))=%s LIMIT 1",(normalized,)).fetchone()
        if match:raise ValueError('Candidate already exists: '+match['name']+'. Select the existing candidate instead of uploading a duplicate.')
        if resume_sha256:
            match=conn.execute('SELECT name FROM candidates WHERE resume_sha256=%s LIMIT 1',(resume_sha256,)).fetchone()
            if match:raise ValueError('This resume has already been uploaded for '+match['name']+'. Choose the existing candidate.')
    # Compute embeddings before opening the transaction, then commit all rows together.
    candidate_id = str(uuid4())
    chunks = []
    for page, content in pages:
        clean = ' '.join(content.split())
        for i, start in enumerate(range(0, len(clean), 850)):
            chunk = clean[start:start+1000]
            if len(chunk) < 30: continue
            chunks.append((str(uuid4()), candidate_id, page, i, chunk, embed_fn(chunk, "RETRIEVAL_DOCUMENT")))
    if not chunks:
        raise ValueError("PDF has no usable extractable text (scanned PDFs need OCR)")
    with connect() as conn:
        conn.execute('SELECT pg_advisory_xact_lock(hashtext(%s))',(normalized,))
        existing=conn.execute("SELECT name FROM candidates WHERE lower(regexp_replace(trim(name),'\\s+',' ','g'))=%s OR (resume_sha256 IS NOT NULL AND resume_sha256=%s) LIMIT 1",(normalized,resume_sha256)).fetchone()
        if existing:raise ValueError('Candidate/resume already exists: '+existing['name']+'. Use the existing candidate.')
        conn.execute("INSERT INTO candidates(id,name,filename,resume_sha256) VALUES (%s,%s,%s,%s)", (candidate_id,name,filename,resume_sha256))
        for cid, person, page, idx, content, vector in chunks:
            conn.execute("""INSERT INTO resume_chunks(id,candidate_id,page_number,chunk_index,content,embedding)
                VALUES (%s,%s,%s,%s,%s,%s::vector)""",
                (cid,person,page,idx,content,str(vector)))
    return {"candidate_id":candidate_id,"name":name,"filename":filename,"chunks":len(chunks)}

def get_candidates(ids: list[str]):
    with connect() as conn:
        rows = conn.execute("SELECT id::text AS id,name,filename FROM candidates WHERE id::text = ANY(%s) AND created_at + ((SELECT retention_days FROM retention_policy WHERE id=1) * interval '1 day') > now()", (ids,)).fetchall()
    return rows

def retrieve(candidate_id: str, vector: list[float], limit: int = 6):
    with connect() as conn:
        rows = conn.execute("""SELECT id::text AS chunk_id, page_number, content,
             (embedding <=> %s::vector) AS distance
             FROM resume_chunks WHERE candidate_id = %s::uuid AND EXISTS (SELECT 1 FROM candidates c WHERE c.id=resume_chunks.candidate_id AND c.created_at + ((SELECT retention_days FROM retention_policy WHERE id=1) * interval '1 day') > now())
             ORDER BY embedding <=> %s::vector LIMIT %s""",
             (str(vector),candidate_id,str(vector),limit)).fetchall()
    return [{**r, "distance":float(r["distance"])} for r in rows]


def list_candidates():
    with connect() as conn:
        return conn.execute("""SELECT c.id::text AS id,c.name,c.filename,c.status,c.status_updated_at,c.created_at,
            count(rc.id)::int AS chunk_count FROM candidates c
            LEFT JOIN resume_chunks rc ON rc.candidate_id=c.id
            WHERE c.created_at + ((SELECT retention_days FROM retention_policy WHERE id=1) * interval '1 day') > now()
            GROUP BY c.id ORDER BY c.created_at DESC""").fetchall()

def get_candidate_detail(candidate_id: str):
    with connect() as conn:
        candidate=conn.execute("""SELECT id::text AS id,name,filename,status,status_updated_at,created_at FROM candidates
            WHERE id=%s::uuid AND created_at + ((SELECT retention_days FROM retention_policy WHERE id=1) * interval '1 day') > now()""",(candidate_id,)).fetchone()
        if candidate is None: return None
        chunks=conn.execute("""SELECT id::text AS id,page_number,chunk_index,content FROM resume_chunks
            WHERE candidate_id=%s::uuid ORDER BY page_number,chunk_index""",(candidate_id,)).fetchall()
        return {**candidate,'chunks':chunks}


def set_candidate_status(candidate_id: str, status: str):
    if status not in {'new','under_review','selected'}:
        raise ValueError('Invalid candidate status')
    with connect() as conn:
        row=conn.execute("UPDATE candidates SET status=%s,status_updated_at=now() WHERE id=%s::uuid AND created_at + ((SELECT retention_days FROM retention_policy WHERE id=1)*interval '1 day')>now() RETURNING id::text AS id,name,status",(status,candidate_id)).fetchone()
        if row:
            conn.execute("INSERT INTO retention_audit(event,candidate_id,actor,details) VALUES ('candidate_status_changed',%s::uuid,'admin',%s::jsonb)",(candidate_id,__import__('json').dumps({'status':status})))
        return row
