from datetime import datetime,timezone
import os
from contextlib import asynccontextmanager
from uuid import uuid4, UUID
import pymupdf as fitz
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request, UploadFile, File, Form, Depends
from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.types import Command
from pydantic import BaseModel, Field, model_validator
from app.graph.builder import build_graph
from app.db.store import setup, save_resume, get_candidates, list_candidates, get_candidate_detail, set_candidate_status
from app.core.gemini import embed
from app.talent_intelligence import router as intelligence_router
from app.retention import router as retention_router, setup_retention, require_admin
from app.journey import router as journey_router, setup_journeys, register_journey, update_journey, JourneyStart
from app.job_builder import router as job_builder_router, build_agent_instructions
from app.hiring import router as hiring_router,setup_hiring

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://talentpilot:talentpilot_dev@localhost:5433/talentpilot")

@asynccontextmanager
async def lifespan(app: FastAPI):
    setup()
    setup_retention()
    setup_journeys()
    setup_hiring()
    with PostgresSaver.from_conn_string(DATABASE_URL) as saver:
        saver.setup()
        app.state.graph = build_graph(saver)
        yield

app = FastAPI(title="TalentPilot AI - Intelligence Studio",version="0.4.2",lifespan=lifespan)
app.include_router(intelligence_router)
app.include_router(retention_router)
app.include_router(journey_router)
app.include_router(job_builder_router)
app.include_router(hiring_router)

def normalize_candidate_name(name: str) -> str:
    normalized = " ".join(name.split())
    if not normalized or normalized.casefold() == "candidate name":
        raise HTTPException(422, "Enter the candidate's real name")
    return normalized

class CandidateStatusRequest(BaseModel):
    status: str = Field(pattern=r'^(new|under_review|selected)$')

@app.patch('/candidates/{candidate_id}/status', dependencies=[Depends(require_admin)], tags=['Candidate lifecycle'])
def update_candidate_status(candidate_id: UUID, payload: CandidateStatusRequest):
    result = set_candidate_status(str(candidate_id),payload.status)
    if not result: raise HTTPException(404,'Candidate not found or expired')
    return result

class StartRequest(BaseModel):
    job_description: str = Field(min_length=10)
    candidate_ids: list[str] = Field(min_length=1,max_length=5)

class ResumeRequest(BaseModel):
    decision: str
    candidate: str | None = None
    @model_validator(mode="after")
    def validate_decision(self):
        if self.decision not in {"approve","reject"}:
            raise ValueError("decision must be approve or reject")
        if self.decision == "approve" and not self.candidate:
            raise ValueError("candidate ID required when approving")
        return self

def config_for(workflow_id):
    return {"configurable":{"thread_id":workflow_id}}

def snapshot(graph, workflow_id):
    state = graph.get_state(config_for(workflow_id))
    if not state.values:
        raise HTTPException(status_code=404,detail="Workflow not found")
    return {"workflow_id":workflow_id,
      "status":"waiting_for_approval" if state.interrupts else ("completed" if not state.next else "running"),
      "next_nodes":list(state.next),"interrupts":[i.value for i in state.interrupts],"state":state.values}

@app.get("/health")
def health(request: Request):
    try:
        request.app.state.graph.get_state(config_for("__health_probe__"))
        return {"status":"ok","checkpoint_store":"reachable","rag_store":"initialized"}
    except Exception as exc:
        raise HTTPException(status_code=503,detail=f"Database unavailable: {type(exc).__name__}") from exc

@app.post("/candidates/upload",status_code=201)
def upload_candidate(name: str = Form(...), file: UploadFile = File(...)):
    name = normalize_candidate_name(name)
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(400,"Only PDF resumes supported")
    content = file.file.read(5_000_001)
    if len(content)>5_000_000:
        raise HTTPException(413,"Maximum PDF size is 5 MB")
    try:
        with fitz.open(stream=content,filetype="pdf") as pdf:
            if pdf.page_count > 25: raise HTTPException(413,"Maximum 25 pages")
            pages = [(i+1,page.get_text("text")) for i,page in enumerate(pdf)]
        import hashlib
        return save_resume(name,file.filename,pages,embed,hashlib.sha256(content).hexdigest())
    except HTTPException: raise
    except ValueError as exc: raise HTTPException(409 if "already exists" in str(exc) else 422,str(exc)) from exc
    except Exception as exc: raise HTTPException(502,f"PDF ingestion failed: {type(exc).__name__}: {exc}") from exc

@app.post('/journeys/start',status_code=201, tags=['Candidate journeys'])
def start_candidate_journey(payload: JourneyStart, request: Request):
    candidate_id=str(payload.candidate_id)
    people=get_candidates([candidate_id])
    if not people:
        raise HTTPException(422,'Candidate unavailable or expired')
    if payload.job_config and payload.job_config.role_title != payload.role_title:
        raise HTTPException(422,'Role title must match job configuration')
    if payload.job_id:
        from app.db.store import connect
        with connect() as conn:
            job=conn.execute('SELECT title,description,expires_at,archived_at FROM hiring_jobs WHERE id=%s',(payload.job_id,)).fetchone()
            assigned=conn.execute('SELECT 1 FROM hiring_job_candidates WHERE job_id=%s AND candidate_id=%s',(payload.job_id,payload.candidate_id)).fetchone()
        if not job or not assigned:raise HTTPException(409,'Candidate must be associated with the saved job')
        if job['archived_at'] or (job['expires_at'] and job['expires_at'] <= datetime.now(timezone.utc)):raise HTTPException(409,'Job is expired or archived')
        if job['title']!=payload.role_title or job['description']!=payload.job_description:raise HTTPException(409,'Job description does not match saved job')
    workflow_id=str(uuid4())
    register_journey(workflow_id,candidate_id,payload.role_title,payload.job_description,payload.job_config.model_dump() if payload.job_config else None,payload.job_id)
    graph=request.app.state.graph
    # The generated instructions are appended to the JD used by existing agents.
    # This preserves the existing graph contract and makes criteria role-specific.
    effective_jd = payload.job_description
    if payload.job_config:
        effective_jd += '\n\n' + build_agent_instructions(payload.job_config)
    initial={'job_description':effective_jd,'candidate_ids':[candidate_id],
       'candidate_names':[people[0]['name']],'candidates':people,'stage':'started'}
    try:
        graph.invoke(initial,config=config_for(workflow_id))
        result=snapshot(graph,workflow_id)
        update_journey(workflow_id,result['status'])
        # Hiring outcomes are scoped to a job; do not change global candidate status.
        return result
    except Exception as exc:
        import logging
        logging.getLogger(__name__).exception('Candidate evaluation failed for workflow %s',workflow_id)
        # Store a safe diagnostic category, never raw provider responses or credentials.
        diagnostic = type(exc).__name__
        error_text = str(exc).lower()
        if '429' in error_text or 'rate limit' in error_text or 'quota' in error_text:
            diagnostic = 'AI provider rate limit or quota exceeded'
        elif 'timeout' in error_text or 'timed out' in error_text:
            diagnostic = 'AI provider request timed out'
        elif 'embedding' in error_text:
            diagnostic = 'Embedding request failed'
        elif 'checkpoint' in error_text:
            diagnostic = 'Workflow checkpoint error'
        update_journey(workflow_id,'failed',diagnostic+'; workflow ID '+workflow_id)
        raise HTTPException(502,detail={'code':'EVALUATION_FAILED','message':'AI evaluation could not be completed. Please retry or contact the administrator.','workflow_id':workflow_id}) from exc

@app.post("/workflows/start",status_code=201)
def start_workflow(payload: StartRequest,request: Request):
    if len(set(payload.candidate_ids)) != len(payload.candidate_ids):
        raise HTTPException(422,"Duplicate candidate IDs")
    people = get_candidates(payload.candidate_ids)
    if len(people)!=len(payload.candidate_ids):
        raise HTTPException(422,"One or more candidate IDs not found")
    workflow_id = str(uuid4())
    initial = {"job_description":payload.job_description,"candidate_ids":payload.candidate_ids,
       "candidate_names":[p["name"] for p in people],"candidates":people,"stage":"started"}
    graph = request.app.state.graph
    graph.invoke(initial,config=config_for(workflow_id))
    # Mark newly evaluated candidates as under review without reopening selected records.
    with __import__('app.db.store',fromlist=['connect']).connect() as conn:
        conn.execute("UPDATE candidates SET status='under_review',status_updated_at=now() WHERE id::text=ANY(%s) AND status='new'", (payload.candidate_ids,))
    return snapshot(graph,workflow_id)

@app.get("/workflows/{workflow_id}")
def get_workflow(workflow_id: str,request: Request):
    return snapshot(request.app.state.graph,workflow_id)

@app.post("/workflows/{workflow_id}/resume")
def resume_workflow(workflow_id: str,payload: ResumeRequest,request: Request):
    graph = request.app.state.graph
    current = snapshot(graph,workflow_id)
    if current["status"]!="waiting_for_approval":
        raise HTTPException(409,"Workflow not awaiting approval")
    if payload.decision=="approve" and payload.candidate not in current["state"]["candidate_ids"]:
        raise HTTPException(422,"Candidate ID not in workflow")
    graph.invoke(Command(resume={"decision":payload.decision,"candidate":payload.candidate}),
       config=config_for(workflow_id))
    result=snapshot(graph,workflow_id)
    update_journey(workflow_id,result["status"])
    return result

@app.get("/workflows/{workflow_id}/history")
def history(workflow_id: str,request: Request):
    graph=request.app.state.graph
    snapshot(graph,workflow_id)
    return [{"checkpoint_id":s.config.get("configurable",{}).get("checkpoint_id"),
       "next_nodes":list(s.next),"stage":s.values.get("stage"),"created_at":s.created_at}
       for s in graph.get_state_history(config_for(workflow_id),limit=30)]


@app.get('/candidates')
def browse_candidates():
    return list_candidates()

@app.get('/candidates/{candidate_id}')
def candidate_details(candidate_id: UUID):
    result=get_candidate_detail(str(candidate_id))
    if result is None: raise HTTPException(404,'Candidate not found or retention expired')
    return result

from pathlib import Path
from fastapi.staticfiles import StaticFiles
FRONTEND_DIR=Path(__file__).resolve().parents[1] / 'frontend'
from fastapi.responses import FileResponse

# Client-side pages are served from the same SPA entry point. Static assets remain
# available through the /dashboard mount below.
_DASHBOARD_ROUTES = ('define-job','pipeline','candidates','selected','admin',
                     'overview','discovery','team','comparison','evaluation','mission','approvals','jobs','home')
# Register static asset routes BEFORE the one-segment SPA route.
# Otherwise /dashboard/styles.css and /dashboard/app.js are treated as pages
# and return index.html, leaving the dashboard unstyled and uninitialized.
@app.get('/dashboard/styles.css', include_in_schema=False)
def dashboard_styles():
    return FileResponse(FRONTEND_DIR / 'styles.css', media_type='text/css')

@app.get('/dashboard/app.js', include_in_schema=False)
def dashboard_script():
    return FileResponse(FRONTEND_DIR / 'app.js', media_type='application/javascript')

@app.get('/dashboard/{page}', include_in_schema=False)
def dashboard_page(page: str):
    if page not in _DASHBOARD_ROUTES:
        raise HTTPException(status_code=404, detail='Dashboard page not found')
    return FileResponse(FRONTEND_DIR / 'index.html')

app.mount('/dashboard',StaticFiles(directory=FRONTEND_DIR,html=True),name='dashboard')

from app.resume_intelligence import router as resume_intelligence_router
app.include_router(resume_intelligence_router)
