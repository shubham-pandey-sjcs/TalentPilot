# TalentPilot AI — Phase 2

LangGraph + Gemini + pgvector + PDF resume ingestion. Five nodes, durable PostgreSQL checkpoints, human approval and simulated outreach.

## Upgrade from Phase 1 (Windows PowerShell)

**Back up your Phase 1 folder and database before upgrading.** The archive is a complete replacement project; copy it into a new folder `talentpilot-phase2`.

1. Copy `.env.example` to `.env`; insert a Gemini API key. Do not commit `.env`.
2. `docker compose up -d` — uses `pgvector/pgvector:pg16`, compatible with an existing PostgreSQL 16 data volume if you retain the original Compose project/volume. To retain your Phase 1 volume, run Compose from the original project folder with the updated compose file; otherwise a new project folder creates a new database volume.
3. `py -3.12 -m venv .venv`
4. `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`
5. `.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000`
6. Open `http://localhost:8000/docs`.

### Using uv

Run `uv sync` to create the project environment and install dependencies, then start the app with `uv run uvicorn app.main:app --reload --port 8000`. Run tests with `uv run pytest -q`.

For the easiest upgrade, stop Phase 1 FastAPI, copy the Phase 2 `app`, `requirements.txt`, `docker-compose.yml` and `.env.example` into the existing Phase 1 folder (keep your `.env` and add GEMINI_API_KEY). Run `docker compose up -d` there to reuse the existing PostgreSQL volume. **Do not run `docker compose down -v`.**

## Test workflow

1. `POST /candidates/upload` using multipart `name` and `file` fields. Supply the actual candidate name; the literal `Candidate Name` placeholder is rejected. Repeat for 2 PDF resumes. Save each `candidate_id`.
2. `POST /workflows/start` with JSON:
   `{"job_description":"Senior Java Spring Boot engineer with PostgreSQL and Docker experience", "candidate_ids":["<first-id>","<second-id>"]}`
3. Inspect `waiting_for_approval` and evidence with `chunk_id`, `page_number`, `content`, `distance`.
4. `GET /workflows/{workflow_id}` and `/history`.
5. `POST /workflows/{workflow_id}/resume` with `{"decision":"approve","candidate":"<first-id>"}`.

## Run tests

Run `.\.venv\Scripts\python.exe -m pytest -q`. The checkpoint recovery test uses PostgreSQL at `DATABASE_URL` (or the local Compose default) and verifies state recovery with a newly opened checkpointer.

## Caveats

- This MVP uses vector retrieval, not yet hybrid BM25/reranking. Candidate IDs isolate retrieval by resume.
- Candidate evaluations are evidence-based qualitative summaries, not validated hiring scores. Human review required.
- PDF text extraction supports text PDFs; scanned PDFs need OCR later.
- Uploaded resume contents are persisted as text chunks, not raw PDFs.
- External API calls are synchronous; rate limits may produce 429 errors. Retrying `/workflows/start` creates a new workflow; use existing workflow ID to inspect failures and do not repeat unnecessarily.
- Gemini API usage incurs quota and potentially billing; do not upload sensitive resumes without authorization.
- This is a local development MVP; add auth, encryption, robust retries, observability and evals before real-world use.
