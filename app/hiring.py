"""Persisted job requisitions and human-reviewed interview responses."""
from uuid import UUID,uuid4
import hashlib
from fastapi import APIRouter,HTTPException,Request,Depends
from datetime import datetime,timezone
from app.retention import require_admin
from pydantic import BaseModel,Field
from psycopg.types.json import Jsonb
from app.job_builder import JobConfig
from app.db.store import connect

router=APIRouter(prefix='/hiring',tags=['Hiring pipeline'])
class JobInput(BaseModel):
    title:str=Field(min_length=2,max_length=180)
    description:str=Field(min_length=20)
    min_years:int=Field(ge=0,le=40,default=0)
    job_config:JobConfig|None=None
    expires_at:datetime|None=None
class InterviewInput(BaseModel):
    question:str=Field(min_length=3)
    answer:str=''  # Empty is valid only for explicitly unanswered questions
    reviewer_notes:str=''
    rating:int|None=Field(default=None,ge=1,le=5)
    status:str=Field(default='answered',pattern='^(answered|unanswered)$')
class DecisionInput(BaseModel):
    decision:str=Field(pattern='^(shortlist|reject|hire|hold)$')
    notes:str=Field(min_length=3)

def setup_hiring():
    with connect() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS hiring_jobs(id UUID PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL,min_years INT NOT NULL DEFAULT 0,created_at TIMESTAMPTZ DEFAULT now())""")
        conn.execute("ALTER TABLE hiring_jobs ADD COLUMN IF NOT EXISTS job_config JSONB")
        conn.execute("ALTER TABLE hiring_jobs ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ")
        conn.execute("ALTER TABLE hiring_jobs ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ")
        conn.execute("""CREATE TABLE IF NOT EXISTS hiring_job_candidates(job_id UUID NOT NULL REFERENCES hiring_jobs(id) ON DELETE CASCADE,candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,created_at TIMESTAMPTZ DEFAULT now(),PRIMARY KEY(job_id,candidate_id))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS hiring_interview_answers(id UUID PRIMARY KEY,journey_id UUID NOT NULL REFERENCES candidate_journeys(id) ON DELETE CASCADE,question TEXT NOT NULL,answer TEXT NOT NULL,reviewer_notes TEXT NOT NULL DEFAULT '',rating INT CHECK(rating BETWEEN 1 AND 5),created_at TIMESTAMPTZ DEFAULT now())""")
        conn.execute("ALTER TABLE hiring_interview_answers ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'answered'")
        conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS hiring_answer_one_per_question ON hiring_interview_answers(journey_id,question)")
        conn.execute("""CREATE TABLE IF NOT EXISTS hiring_stage_approvals(journey_id UUID PRIMARY KEY REFERENCES candidate_journeys(id) ON DELETE CASCADE,decision TEXT NOT NULL CHECK(decision IN ('approve','reject')),notes TEXT NOT NULL DEFAULT '',created_at TIMESTAMPTZ DEFAULT now())""")
        conn.execute("""CREATE TABLE IF NOT EXISTS hiring_decisions(id UUID PRIMARY KEY,journey_id UUID NOT NULL REFERENCES candidate_journeys(id) ON DELETE CASCADE,decision TEXT NOT NULL,notes TEXT NOT NULL,created_at TIMESTAMPTZ DEFAULT now())""")
        conn.execute("""CREATE TABLE IF NOT EXISTS hiring_interview_questions(
            journey_id UUID NOT NULL REFERENCES candidate_journeys(id) ON DELETE CASCADE,
            ordinal INT NOT NULL,question TEXT NOT NULL,source TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(journey_id,ordinal))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS hiring_decision_revisions(
            id UUID PRIMARY KEY,decision_id UUID NOT NULL REFERENCES hiring_decisions(id) ON DELETE CASCADE,
            journey_id UUID NOT NULL REFERENCES candidate_journeys(id) ON DELETE CASCADE,
            previous_decision TEXT NOT NULL,new_decision TEXT NOT NULL,
            previous_notes TEXT NOT NULL,new_notes TEXT NOT NULL,
            changed_at TIMESTAMPTZ NOT NULL DEFAULT now())""")
        # Safe legacy migration: match by title+JD only when exactly one saved job matches.
        conn.execute("""UPDATE candidate_journeys j SET job_id=h.id FROM hiring_jobs h
            WHERE j.job_id IS NULL AND j.role_title=h.title AND j.job_description=h.description
            AND (SELECT COUNT(*) FROM hiring_jobs x WHERE x.title=j.role_title AND x.description=j.job_description)=1
            AND EXISTS (SELECT 1 FROM hiring_job_candidates jc WHERE jc.job_id=h.id AND jc.candidate_id=j.candidate_id)""")

@router.post('/jobs',status_code=201)
def create_job(payload:JobInput):
    with connect() as conn:
        return conn.execute('INSERT INTO hiring_jobs(id,title,description,min_years,job_config,expires_at) VALUES (%s,%s,%s,%s,%s,%s) RETURNING id::text AS id,title,description,min_years,job_config,created_at,expires_at',(uuid4(),payload.title,payload.description,payload.min_years,Jsonb(payload.job_config.model_dump()) if payload.job_config else None,payload.expires_at)).fetchone()
@router.get('/jobs')
def jobs():
    with connect() as conn:
        return conn.execute("""SELECT id::text AS id,title,description,min_years,job_config,created_at,expires_at,archived_at,
            CASE WHEN archived_at IS NOT NULL THEN 'archived' WHEN expires_at IS NOT NULL AND expires_at <= now() THEN 'expired' ELSE 'active' END AS status
            FROM hiring_jobs ORDER BY created_at DESC""").fetchall()
class JobExpiryInput(BaseModel):
    expires_at:datetime|None=None

@router.put('/admin/jobs/{job_id}/expiry',dependencies=[Depends(require_admin)])
def set_job_expiry(job_id:UUID,payload:JobExpiryInput):
    with connect() as conn:
        row=conn.execute('UPDATE hiring_jobs SET expires_at=%s WHERE id=%s RETURNING id::text AS id,expires_at',(payload.expires_at,job_id)).fetchone()
    if not row:raise HTTPException(404,'Job not found')
    return row

@router.post('/admin/jobs/{job_id}/archive',dependencies=[Depends(require_admin)])
def archive_job(job_id:UUID):
    with connect() as conn:
        row=conn.execute('UPDATE hiring_jobs SET archived_at=now() WHERE id=%s RETURNING id::text AS id,archived_at',(job_id,)).fetchone()
    if not row:raise HTTPException(404,'Job not found')
    return row

@router.post('/admin/jobs/{job_id}/restore',dependencies=[Depends(require_admin)])
def restore_job(job_id:UUID):
    with connect() as conn:
        row=conn.execute('UPDATE hiring_jobs SET archived_at=NULL WHERE id=%s RETURNING id::text AS id',(job_id,)).fetchone()
    if not row:raise HTTPException(404,'Job not found')
    return row

@router.post('/jobs/{job_id}/candidates/{candidate_id}',status_code=201)
def assign_candidate(job_id:UUID,candidate_id:UUID):
    with connect() as conn:
        if not conn.execute('SELECT 1 FROM hiring_jobs WHERE id=%s',(job_id,)).fetchone():raise HTTPException(404,'Job not found')
        if conn.execute('SELECT 1 FROM hiring_jobs WHERE id=%s AND (archived_at IS NOT NULL OR (expires_at IS NOT NULL AND expires_at <= now()))',(job_id,)).fetchone():raise HTTPException(409,'Job is expired or archived')
        if not conn.execute('SELECT 1 FROM candidates WHERE id=%s',(candidate_id,)).fetchone():raise HTTPException(404,'Candidate not found')
        conn.execute('INSERT INTO hiring_job_candidates(job_id,candidate_id) VALUES (%s,%s) ON CONFLICT DO NOTHING',(job_id,candidate_id))
    return {'job_id':str(job_id),'candidate_id':str(candidate_id)}
@router.get('/jobs/{job_id}/candidates')
def job_candidates(job_id:UUID):
    with connect() as conn:
        return conn.execute('SELECT c.id::text AS id,c.name,c.filename,c.status FROM hiring_job_candidates jc JOIN candidates c ON c.id=jc.candidate_id WHERE jc.job_id=%s ORDER BY jc.created_at',(job_id,)).fetchall()
@router.get('/jobs/{job_id}/candidate-statuses')
def candidate_job_statuses(job_id:UUID):
    """Job-scoped status; never mutate a candidate's global status."""
    with connect() as conn:
        job=conn.execute('SELECT id,title,description FROM hiring_jobs WHERE id=%s',(job_id,)).fetchone()
        if not job:raise HTTPException(404,'Job not found')
        rows=conn.execute('''SELECT jc.candidate_id::text AS candidate_id,
              j.id::text AS journey_id, a.decision AS approval,
              d.decision AS final_decision,d.notes AS decision_notes,d.created_at AS decided_at
          FROM hiring_job_candidates jc
          LEFT JOIN LATERAL (
             SELECT id FROM candidate_journeys
             WHERE candidate_id=jc.candidate_id AND job_id=%s
             ORDER BY created_at DESC LIMIT 1
          ) j ON TRUE
          LEFT JOIN hiring_stage_approvals a ON a.journey_id=j.id
          LEFT JOIN LATERAL (
             SELECT decision,notes,created_at FROM hiring_decisions
             WHERE journey_id=j.id ORDER BY created_at DESC LIMIT 1
          ) d ON TRUE
          WHERE jc.job_id=%s''',(job_id,job_id)).fetchall()
    return rows

@router.get('/candidate-decision-directory')
def candidate_decision_directory():
    """All saved job-scoped decisions, including shortlist and hire, for candidate directories."""
    with connect() as conn:
        return conn.execute("""SELECT jc.candidate_id::text AS candidate_id,
          h.id::text AS job_id, h.title AS job_title, h.job_config AS job_config,
          j.id::text AS journey_id,
          a.decision AS approval,
          d.decision AS final_decision,
          d.notes AS decision_notes,
          d.created_at AS decided_at
          FROM hiring_job_candidates jc
          JOIN hiring_jobs h ON h.id=jc.job_id
          LEFT JOIN LATERAL (
            SELECT id FROM candidate_journeys
            WHERE candidate_id=jc.candidate_id AND job_id=h.id
            ORDER BY created_at DESC LIMIT 1
          ) j ON TRUE
          LEFT JOIN hiring_stage_approvals a ON a.journey_id=j.id
          LEFT JOIN LATERAL (
            SELECT decision,notes,created_at FROM hiring_decisions
            WHERE journey_id=j.id ORDER BY created_at DESC LIMIT 1
          ) d ON TRUE
          ORDER BY d.created_at DESC NULLS LAST, h.created_at DESC""").fetchall()

@router.post('/jobs/{job_id}/candidates/{candidate_id}/reevaluation')
def request_reevaluation(job_id:UUID,candidate_id:UUID):
    """Authorize a new evaluation attempt only after a final rejection."""
    with connect() as conn:
        job=conn.execute('SELECT title,description,job_config FROM hiring_jobs WHERE id=%s',(job_id,)).fetchone()
        if not job:raise HTTPException(404,'Job not found')
        assigned=conn.execute('SELECT 1 FROM hiring_job_candidates WHERE job_id=%s AND candidate_id=%s',(job_id,candidate_id)).fetchone()
        if not assigned:raise HTTPException(409,'Candidate must belong to the job')
        last=conn.execute("""SELECT COALESCE(d.decision,a.decision) AS decision FROM candidate_journeys j
          LEFT JOIN hiring_stage_approvals a ON a.journey_id=j.id
          LEFT JOIN LATERAL (SELECT decision FROM hiring_decisions WHERE journey_id=j.id ORDER BY created_at DESC LIMIT 1) d ON TRUE
          WHERE j.candidate_id=%s AND j.job_id=%s
          ORDER BY j.created_at DESC LIMIT 1""",(candidate_id,job_id)).fetchone()
        if not last or last['decision']!='reject':raise HTTPException(409,'Re-evaluation is only available for rejected candidates')
        return {'allowed':True,'candidate_id':str(candidate_id),'job_id':str(job_id),'next_attempt':conn.execute('SELECT COUNT(*) AS n FROM candidate_journeys WHERE candidate_id=%s AND job_id=%s',(candidate_id,job_id)).fetchone()['n']+1}

class StageApproval(BaseModel):
    decision:str=Field(pattern='^(approve|reject)$')
    notes:str=''

@router.get('/journeys/{journey_id}/approval')
def approval_status(journey_id:UUID):
    with connect() as conn:
        return conn.execute('SELECT decision,notes FROM hiring_stage_approvals WHERE journey_id=%s',(journey_id,)).fetchone() or {'decision':None}

@router.post('/journeys/{journey_id}/approval')
def approve_stage(journey_id:UUID,payload:StageApproval,request:Request):
    from app.main_helpers import graph_snapshot
    with connect() as conn:
        row=conn.execute('SELECT candidate_id::text AS candidate_id FROM candidate_journeys WHERE id=%s',(journey_id,)).fetchone()
        if not row:raise HTTPException(404,'Evaluation not found')
        if conn.execute('SELECT 1 FROM hiring_stage_approvals WHERE journey_id=%s',(journey_id,)).fetchone():raise HTTPException(409,'Review already decided')
        state=graph_snapshot(request.app.state.graph,str(journey_id))['state']
        if not state.get('evaluations',{}).get(row['candidate_id']):raise HTTPException(409,'Evaluation incomplete')
        conn.execute('INSERT INTO hiring_stage_approvals(journey_id,decision,notes) VALUES (%s,%s,%s)',(journey_id,payload.decision,payload.notes))
    return {'decision':payload.decision}

def build_interview_questions(journey_id:UUID,request:Request):
    "Freeze questions per attempt; later attempts get a genuinely different set."
    from app.main_helpers import graph_snapshot
    with connect() as conn:
        row=conn.execute('''SELECT candidate_id::text AS candidate_id,role_title,job_description,
               job_config,job_id,created_at FROM candidate_journeys WHERE id=%s''',(journey_id,)).fetchone()
        if not row:raise HTTPException(404,'Candidate journey not found')
        saved=conn.execute('SELECT question,source FROM hiring_interview_questions WHERE journey_id=%s ORDER BY ordinal',(journey_id,)).fetchall()
        if saved:return {'questions':[r['question'] for r in saved],'source':saved[0]['source']}
        if row['job_id']:
            count=conn.execute('''SELECT COUNT(*) AS n FROM candidate_journeys
              WHERE candidate_id=%s AND job_id=%s AND (created_at < %s OR (created_at=%s AND id<=%s))''',
              (row['candidate_id'],row['job_id'],row['created_at'],row['created_at'],journey_id)).fetchone()['n']
        else:
            count=1
    attempt=max(1,count)
    state={}
    try:state=graph_snapshot(request.app.state.graph,str(journey_id))['state']
    except Exception:pass
    cid=row['candidate_id']
    original=state.get('interview_plans',{}).get(cid,[])
    config=row['job_config'] or {}
    ev=state.get('evaluations',{}).get(cid) or {}
    if not isinstance(ev,dict):ev={}
    skills=list(dict.fromkeys((config.get('required_skills') or [])+(ev.get('missing_or_unclear_skills') or [])+(ev.get('supported_skills') or [])))
    role=row['role_title']
    # Stable candidate+job+attempt fingerprint; never use Python's randomized hash().
    # The same journey always gets the same questions, while different candidates
    # and subsequent attempts get different scenario/skill combinations.
    fingerprint=hashlib.sha256(f"{cid}:{row['job_id'] or role}:{attempt}".encode()).digest()
    candidate_offset=int.from_bytes(fingerprint[:4],'big')
    if attempt==1 and original:
        questions=[q if isinstance(q,str) else q.get('question',q.get('text',str(q))) for q in original]
        questions.append(f'In the context of {role}, walk through a technical choice you made in a real project, including the evidence you used to validate it. Focus on {skills[candidate_offset%len(skills)] if skills else role}.')
        source='ai_plus_candidate_specific'
    else:
        # Deliberately rotate the actual question wording by attempt number.
        templates=[
          'Walk through a real {skill} implementation. What was your contribution and how did you validate it?',
          'A production issue involves {skill}. How would you isolate the cause, fix it, and prevent recurrence?',
          'Design a maintainable solution using {skill}. Which alternatives would you reject and why?',
          'Explain a performance or reliability trade-off involving {skill}, using a measurable example.',
          'How would you test and deploy a change involving {skill} while limiting production risk?',
          'Describe a difficult debugging scenario involving {skill} and the evidence you would collect.'
        ]
        if not skills:skills=[role,'problem solving','system design']
        # Vary both the order of assessed skills and question styles per candidate.
        # Preserve the full skill set; the first five are selected by a stable rotation.
        shift=candidate_offset%len(skills)
        ordered_skills=skills[shift:]+skills[:shift]
        questions=[templates[(candidate_offset+attempt-1+i)%len(templates)].format(skill=skill)
                   for i,skill in enumerate(ordered_skills[:5])]
        scenarios=[
          f'For {role}, design an incident-response plan for a critical outage and justify your first three actions.',
          f'For {role}, explain how you would redesign an unreliable service under increasing load.',
          f'For {role}, review a flawed architecture and propose an incremental migration plan.',
          f'For {role}, compare two deployment strategies and describe how you would roll back safely.'
        ]
        questions.extend([scenarios[(candidate_offset+attempt-1)%len(scenarios)],scenarios[(candidate_offset+attempt)%len(scenarios)]])
        source='candidate_and_attempt_specific_criteria'
    # On reevaluation do not repeat the previous attempt's exact question text.
    if attempt>1 and row['job_id']:
        with connect() as conn:
            previous={r['question'] for r in conn.execute('''SELECT q.question FROM hiring_interview_questions q
              JOIN candidate_journeys j ON j.id=q.journey_id
              WHERE j.candidate_id=%s AND j.job_id=%s AND j.id<>%s''',(cid,row['job_id'],journey_id)).fetchall()}
        questions=[q if q not in previous else f'{q} Explain a different project scenario for evaluation attempt {attempt}.' for q in questions]
    with connect() as conn:
        for i,q in enumerate(questions):
            conn.execute('''INSERT INTO hiring_interview_questions(journey_id,ordinal,question,source)
              VALUES (%s,%s,%s,%s) ON CONFLICT (journey_id,ordinal) DO NOTHING''',(journey_id,i,str(q),source))
        stored=conn.execute('SELECT question,source FROM hiring_interview_questions WHERE journey_id=%s ORDER BY ordinal',(journey_id,)).fetchall()
    return {'questions':[r['question'] for r in stored],'source':stored[0]['source'] if stored else source,'attempt':attempt}

@router.get('/journeys/{journey_id}/questions')
def questions_for_interview(journey_id:UUID,request:Request):
    return build_interview_questions(journey_id,request)

@router.post('/journeys/{journey_id}/answers',status_code=201)
def add_answer(journey_id:UUID,payload:InterviewInput):
    with connect() as conn:
        if not conn.execute('SELECT 1 FROM candidate_journeys WHERE id=%s',(journey_id,)).fetchone():raise HTTPException(404,'Evaluation not found')
        approval=conn.execute('SELECT decision FROM hiring_stage_approvals WHERE journey_id=%s',(journey_id,)).fetchone()
        if not approval or approval['decision']!='approve':raise HTTPException(409,'Approval required before interview')
        if payload.status=='answered' and not payload.answer.strip():raise HTTPException(422,'Answer required for answered question')
        if payload.status=='unanswered' and not payload.reviewer_notes.strip():raise HTTPException(422,'Reason required for unanswered question')
        return conn.execute("""INSERT INTO hiring_interview_answers(id,journey_id,question,answer,reviewer_notes,rating,status)
            VALUES (%s,%s,%s,%s,%s,%s,%s)
            ON CONFLICT (journey_id,question) DO UPDATE SET answer=EXCLUDED.answer,reviewer_notes=EXCLUDED.reviewer_notes,rating=EXCLUDED.rating,status=EXCLUDED.status,created_at=now()
            RETURNING id::text AS id,question,answer,reviewer_notes,rating,status,created_at""",(uuid4(),journey_id,payload.question,payload.answer if payload.status=='answered' else '',payload.reviewer_notes,payload.rating if payload.status=='answered' else None,payload.status)).fetchone()
@router.get('/journeys/{journey_id}/answers')
def answers(journey_id:UUID):
    with connect() as conn:
        return conn.execute('SELECT id::text AS id,question,answer,reviewer_notes,rating,status,created_at FROM hiring_interview_answers WHERE journey_id=%s ORDER BY created_at',(journey_id,)).fetchall()
@router.post('/journeys/{journey_id}/decisions',status_code=201)
def add_decision(journey_id:UUID,payload:DecisionInput,request:Request):
    with connect() as conn:
        if not conn.execute('SELECT 1 FROM candidate_journeys WHERE id=%s',(journey_id,)).fetchone():raise HTTPException(404,'Evaluation not found')
        approval=conn.execute('SELECT decision FROM hiring_stage_approvals WHERE journey_id=%s',(journey_id,)).fetchone()
        if not approval:raise HTTPException(409,'Review approval or rejection required')
        if approval['decision']=='reject' and payload.decision not in ('reject','hold'):raise HTTPException(409,'Rejected candidate cannot be hired')
        if payload.decision in ('hire','shortlist'):
            if not conn.execute("SELECT 1 FROM hiring_interview_answers WHERE journey_id=%s AND status='answered'",(journey_id,)).fetchone():
                raise HTTPException(409,'At least one answered interview question is required before hiring or shortlisting')
            planned=build_interview_questions(journey_id,request)['questions']
            recorded={r['question'] for r in conn.execute('SELECT question FROM hiring_interview_answers WHERE journey_id=%s',(journey_id,)).fetchall()}
            if any(str(q) not in recorded for q in planned):
                raise HTTPException(409,'Mark every interview question Answered or Unanswered before shortlisting or hiring')
        if conn.execute('SELECT 1 FROM hiring_decisions WHERE journey_id=%s',(journey_id,)).fetchone():raise HTTPException(409,'Final decision already recorded')
        return conn.execute('INSERT INTO hiring_decisions(id,journey_id,decision,notes) VALUES (%s,%s,%s,%s) RETURNING id::text AS id,decision,notes,created_at',(uuid4(),journey_id,payload.decision,payload.notes)).fetchone()
@router.patch('/journeys/{journey_id}/decisions/{decision_id}')
def revise_decision(journey_id:UUID,decision_id:UUID,payload:DecisionInput,request:Request):
    "Explicit correction with audit trail; no silent overwrite of past outcomes."
    with connect() as conn:
        row=conn.execute('''SELECT id,decision,notes FROM hiring_decisions
           WHERE id=%s AND journey_id=%s FOR UPDATE''',(decision_id,journey_id)).fetchone()
        if not row:raise HTTPException(404,'Decision not found')
        latest=conn.execute('''SELECT id FROM hiring_decisions WHERE journey_id=%s
           ORDER BY created_at DESC,id DESC LIMIT 1''',(journey_id,)).fetchone()
        if latest['id']!=decision_id:raise HTTPException(409,'Only the latest decision can be revised')
        approval=conn.execute('SELECT decision FROM hiring_stage_approvals WHERE journey_id=%s',(journey_id,)).fetchone()
        if not approval:raise HTTPException(409,'Human review required')
        if approval['decision']=='reject' and payload.decision not in ('reject','hold'):
            raise HTTPException(409,'To select a rejected candidate, start a new evaluation and interview first')
        if payload.decision in ('hire','shortlist'):
            answers=conn.execute('SELECT question,status FROM hiring_interview_answers WHERE journey_id=%s',(journey_id,)).fetchall()
            if not any(a['status']=='answered' for a in answers):
                raise HTTPException(409,'At least one answered interview question required')
            planned=build_interview_questions(journey_id,request)['questions']
            if any(q not in {a['question'] for a in answers} for q in planned):
                raise HTTPException(409,'Every interview question must be marked before selection')
        if row['decision']==payload.decision and row['notes']==payload.notes:
            return {'id':str(decision_id),'decision':row['decision'],'notes':row['notes'],'unchanged':True}
        conn.execute('''INSERT INTO hiring_decision_revisions
          (id,decision_id,journey_id,previous_decision,new_decision,previous_notes,new_notes)
          VALUES (%s,%s,%s,%s,%s,%s,%s)''',(uuid4(),decision_id,journey_id,row['decision'],payload.decision,row['notes'],payload.notes))
        result=conn.execute('''UPDATE hiring_decisions SET decision=%s,notes=%s,created_at=now()
          WHERE id=%s RETURNING id::text AS id,decision,notes,created_at''',(payload.decision,payload.notes,decision_id)).fetchone()
    return result

@router.get('/journeys/{journey_id}/decision-history')
def decision_history(journey_id:UUID):
    with connect() as conn:
        return conn.execute('''SELECT previous_decision,new_decision,previous_notes,new_notes,changed_at
           FROM hiring_decision_revisions WHERE journey_id=%s ORDER BY changed_at''',(journey_id,)).fetchall()

@router.get('/journeys/{journey_id}/decisions')
def decisions(journey_id:UUID):
    with connect() as conn:
        return conn.execute('SELECT id::text AS id,decision,notes,created_at FROM hiring_decisions WHERE journey_id=%s ORDER BY created_at',(journey_id,)).fetchall()
