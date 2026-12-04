"""Persistent candidate-to-workflow association. LangGraph remains source of agent state."""
from uuid import UUID
from psycopg.types.json import Jsonb
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from app.job_builder import JobConfig
from app.db.store import connect, get_candidate_detail
from app.main_helpers import graph_snapshot, graph_config

router = APIRouter(prefix='/journeys', tags=['Candidate journeys'])

class JourneyStart(BaseModel):
    candidate_id: UUID
    job_id: UUID | None = None
    job_description: str = Field(min_length=10)
    role_title: str = Field(min_length=2, max_length=180)
    job_config: JobConfig | None = None

def setup_journeys():
    with connect() as conn:
        conn.execute('''CREATE TABLE IF NOT EXISTS candidate_journeys (
          id UUID PRIMARY KEY, candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
          role_title TEXT NOT NULL, job_description TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'started', error TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())''')
        conn.execute('ALTER TABLE candidate_journeys ADD COLUMN IF NOT EXISTS job_config JSONB')
        conn.execute('ALTER TABLE candidate_journeys ADD COLUMN IF NOT EXISTS job_id UUID')
        conn.execute('CREATE INDEX IF NOT EXISTS candidate_journeys_job_candidate_idx ON candidate_journeys(job_id,candidate_id,created_at DESC)')
        conn.execute('CREATE INDEX IF NOT EXISTS candidate_journeys_candidate_idx ON candidate_journeys(candidate_id,created_at DESC)')

def register_journey(workflow_id, candidate_id, role_title, job_description, job_config=None, job_id=None):
    with connect() as conn:
        conn.execute('INSERT INTO candidate_journeys(id,candidate_id,role_title,job_description,job_config,job_id) VALUES (%s,%s,%s,%s,%s,%s)',(workflow_id,candidate_id,role_title,job_description,Jsonb(job_config) if job_config else None,job_id))

def update_journey(workflow_id, status, error=None):
    with connect() as conn:
        conn.execute('UPDATE candidate_journeys SET status=%s,error=%s,updated_at=now() WHERE id=%s',(status,error,workflow_id))

def journey_detail(graph,row):
    result=dict(row)
    try:
        snap=graph_snapshot(graph,str(row['id']))
        if row['status'] != 'failed':
            result['status']=snap['status']
        result['stage']=snap['state'].get('stage','started')
        result['evaluation']=snap['state'].get('evaluations',{}).get(str(row['candidate_id']))
        result['questions']=snap['state'].get('interview_plans',{}).get(str(row['candidate_id']),[])
        result['requirements']=snap['state'].get('job_requirements',[])
        result['evidence']=snap['state'].get('evidence',{}).get(str(row['candidate_id']),[])
        result['approval']=snap['state'].get('approval')
        result['next_nodes']=snap['next_nodes']
        result['evaluation_state']='ready' if result['evaluation'] else ('failed' if row['status']=='failed' else 'processing')
    except Exception as exc:
        result['checkpoint_error']=type(exc).__name__ + ': ' + str(exc)[:250]
        result['evaluation_state']='failed' if row['status']=='failed' else 'checkpoint_unavailable'
        result['stage']=row['status']
        result['evaluation']=None
        result['questions']=[]
        result['requirements']=[]
        result['evidence']=[]
        result['approval']=None
        result['next_nodes']=[]
    return result

@router.get('/candidate/{candidate_id}')
def list_journeys(candidate_id: UUID, request: Request):
    if not get_candidate_detail(str(candidate_id)):
        raise HTTPException(404,'Candidate not found or expired')
    with connect() as conn:
        rows=conn.execute('SELECT id::text AS id,candidate_id::text AS candidate_id,job_id::text AS job_id,role_title,job_description,job_config,status,error,created_at,updated_at FROM candidate_journeys WHERE candidate_id=%s ORDER BY created_at DESC',(candidate_id,)).fetchall()
    return [journey_detail(request.app.state.graph,row) for row in rows]

@router.get('/{journey_id}/timeline')
def journey_timeline(journey_id: UUID, request: Request):
    with connect() as conn:
        row=conn.execute('SELECT id::text AS id,candidate_id::text AS candidate_id FROM candidate_journeys WHERE id=%s',(journey_id,)).fetchone()
    if not row or not get_candidate_detail(row['candidate_id']):
        raise HTTPException(404,'Journey not found or candidate expired')
    graph=request.app.state.graph
    try:
        events=[{'stage':s.values.get('stage','started'),'created_at':s.created_at,'next_nodes':list(s.next)} for s in graph.get_state_history(graph_config(str(journey_id)),limit=40)]
    except Exception as exc:
        raise HTTPException(503,'Workflow history unavailable: '+type(exc).__name__) from exc
    return list(reversed(events))
