"""Candidate retention policy and deletion API. Mount with app.include_router(router)."""
import os
import hmac
from datetime import datetime, timezone
from uuid import UUID
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from app.db.store import connect
from dotenv import load_dotenv
load_dotenv()
router = APIRouter(prefix='/admin', tags=['Admin retention'])


def require_admin(x_admin_key: str | None = Header(default=None)):
    secret = os.getenv('TALENTPILOT_ADMIN_KEY', '').strip()
    if not secret:
        raise HTTPException(503, 'Admin API disabled: configure TALENTPILOT_ADMIN_KEY')
    if not x_admin_key or not hmac.compare_digest(x_admin_key, secret):
        raise HTTPException(403, 'Administrator authorization required')


class Policy(BaseModel):
    retention_days: int = Field(90, ge=1, le=3650)
    auto_delete: bool = True
    notify_before_days: int = Field(7, ge=0, le=365)


def setup_retention():
    with connect() as conn:
        conn.execute('''CREATE TABLE IF NOT EXISTS retention_policy (
          id INTEGER PRIMARY KEY CHECK (id=1), retention_days INTEGER NOT NULL CHECK(retention_days BETWEEN 1 AND 3650),
          auto_delete BOOLEAN NOT NULL, notify_before_days INTEGER NOT NULL CHECK(notify_before_days BETWEEN 0 AND 365),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now())''')
        conn.execute('''INSERT INTO retention_policy(id,retention_days,auto_delete,notify_before_days)
          VALUES (1,90,true,7) ON CONFLICT(id) DO NOTHING''')
        conn.execute('''CREATE TABLE IF NOT EXISTS retention_audit (
          id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, event TEXT NOT NULL,
          candidate_id UUID, actor TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          details JSONB NOT NULL DEFAULT '{}'::jsonb)''')


def policy_row(conn):
    row=conn.execute('SELECT retention_days,auto_delete,notify_before_days,updated_at FROM retention_policy WHERE id=1').fetchone()
    if not row: raise HTTPException(503, 'Run retention schema initialization first')
    return row


def candidate_rows(conn, days, condition='', params=()):
    return conn.execute(f'''SELECT c.id::text AS id,c.name,c.filename,c.created_at,
      c.created_at + (%s * interval '1 day') AS expires_at,
      (c.created_at + (%s * interval '1 day') <= now()) AS expired
      FROM candidates c WHERE 1=1 {condition} ORDER BY c.created_at ASC''', (days,days,*params)).fetchall()


@router.get('/retention-policy', dependencies=[Depends(require_admin)])
def get_policy():
    with connect() as conn: return policy_row(conn)


@router.post('/retention-policy/preview', dependencies=[Depends(require_admin)])
def preview_policy(proposed: Policy):
    with connect() as conn:
        rows=candidate_rows(conn,proposed.retention_days,'AND c.created_at + (%s * interval \'1 day\') <= now()', (proposed.retention_days,))
        return {'affected_count':len(rows),'affected_candidates':rows[:50], 'truncated':len(rows)>50}


@router.put('/retention-policy', dependencies=[Depends(require_admin)])
def update_policy(proposed: Policy):
    with connect() as conn:
        conn.execute('''UPDATE retention_policy SET retention_days=%s,auto_delete=%s,
          notify_before_days=%s,updated_at=now() WHERE id=1''',
          (proposed.retention_days,proposed.auto_delete,proposed.notify_before_days))
        conn.execute("INSERT INTO retention_audit(event,actor,details) VALUES ('policy_updated','admin',%s::jsonb)", (proposed.model_dump_json(),))
        return policy_row(conn)


@router.get('/candidates/expiring', dependencies=[Depends(require_admin)])
def expiring_candidates():
    with connect() as conn:
        p=policy_row(conn)
        rows=candidate_rows(conn,p['retention_days'],
          "AND c.created_at + (%s * interval '1 day') <= now() + (%s * interval '1 day')",
          (p['retention_days'],p['notify_before_days']))
        return {'candidates':rows,'count':len(rows)}


def cleanup_expired(dry_run=True):
    """Atomic candidate+chunk deletion; no external model calls."""
    with connect() as conn:
        p=policy_row(conn)
        rows=candidate_rows(conn,p['retention_days'],
          "AND c.created_at + (%s * interval '1 day') <= now()",(p['retention_days'],))
        deleted_count = 0
        if not dry_run and p['auto_delete']:
            # Recheck expiry under the transaction, so policy updates are respected.
            for item in rows:
                deleted=conn.execute('''DELETE FROM candidates WHERE id=%s::uuid
                  AND created_at + (%s * interval '1 day') <= now() RETURNING id''',
                  (item['id'],p['retention_days'])).fetchone()
                if deleted:
                    deleted_count += 1
                    conn.execute("INSERT INTO retention_audit(event,candidate_id,actor) VALUES ('candidate_deleted',%s::uuid,'retention_worker')",(item['id'],))
        return {'eligible':len(rows),'deleted':deleted_count,
                'auto_delete':p['auto_delete'],'dry_run':dry_run}


@router.post('/retention/cleanup', dependencies=[Depends(require_admin)])
def cleanup(dry_run: bool = True):
    return cleanup_expired(dry_run)


@router.delete('/candidates/{candidate_id}', dependencies=[Depends(require_admin)])
def delete_candidate(candidate_id: UUID):
    with connect() as conn:
        deleted=conn.execute('DELETE FROM candidates WHERE id=%s RETURNING id',(candidate_id,)).fetchone()
        if not deleted: raise HTTPException(404,'Candidate not found')
        conn.execute("INSERT INTO retention_audit(event,candidate_id,actor) VALUES ('candidate_deleted',%s,'admin')",(candidate_id,))
        return {'deleted':True,'candidate_id':str(candidate_id),
                'note':'Candidate and resume_chunks removed. Historical LangGraph checkpoints may still contain candidate data.'}


@router.get('/retention/audit', dependencies=[Depends(require_admin)])
def audit(limit: int = 50):
    with connect() as conn:
        return conn.execute('''SELECT id,event,candidate_id::text AS candidate_id,actor,occurred_at,details
          FROM retention_audit ORDER BY id DESC LIMIT %s''',(max(1,min(limit,200)),)).fetchall()
