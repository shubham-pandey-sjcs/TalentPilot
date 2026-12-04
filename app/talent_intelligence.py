"""Phase 4 additive intelligence endpoints. No LangGraph code is replaced."""
import re
from uuid import UUID
from fastapi import APIRouter, HTTPException
from openai import APIError, RateLimitError
from pydantic import BaseModel, Field
from app.db.store import connect
from app.core.gemini import embed

router = APIRouter(prefix="/intelligence", tags=["Talent Intelligence Studio"])

class SearchRequest(BaseModel):
    query: str = Field(min_length=3, max_length=1500)
    limit: int = Field(default=12, ge=1, le=50)

class TeamRequest(BaseModel):
    requirements: str = Field(min_length=10, max_length=2500)
    team_size: int = Field(default=3, ge=1, le=8)


def _embed(text):
    # Supports both legacy Gemini embed(text, task_type) and newer OpenRouter embed(text).
    import inspect
    params = inspect.signature(embed).parameters
    if len(params) >= 2:
        return embed(text, "RETRIEVAL_QUERY")
    return embed(text)


def _rank(query, limit=12):
    try:
        vec = _embed(query)
    except RateLimitError as exc:
        raise HTTPException(503, detail="Embedding provider rate limit reached. Check OpenRouter quota and retry.") from exc
    except APIError as exc:
        raise HTTPException(502, detail=f"OpenRouter embedding request failed: {str(exc)[:280]}") from exc
    if len(vec) != 768:
        raise HTTPException(502, "Embedding must be 768 dimensions")
    try:
      with connect() as conn:
        rows = conn.execute("""SELECT c.id::text AS candidate_id, c.name, c.filename,
              rc.id::text AS chunk_id, rc.page_number, rc.content,
              (rc.embedding <=> %s::vector)::float AS distance
              FROM resume_chunks rc JOIN candidates c ON c.id=rc.candidate_id
              WHERE c.status <> 'selected' AND c.created_at + ((SELECT retention_days FROM retention_policy WHERE id=1) * interval '1 day') > now()
              ORDER BY rc.embedding <=> %s::vector LIMIT %s""",
              (str(vec), str(vec), max(40, limit*8))).fetchall()
    except Exception as exc:
        raise HTTPException(502, detail=f"Vector search failed ({type(exc).__name__}): {str(exc)[:260]}") from exc
    grouped = {}
    for r in rows:
        key = r['candidate_id']
        if key not in grouped:
            grouped[key] = {'candidate_id':key,'name':r['name'],'filename':r['filename'],
                            'evidence':[], 'distances':[]}
        grouped[key]['distances'].append(float(r['distance']))
        if len(grouped[key]['evidence']) < 3:
            grouped[key]['evidence'].append({'chunk_id':r['chunk_id'],'page_number':r['page_number'],
                'content':r['content'][:950], 'distance':round(float(r['distance']),4)})
    results = []
    for c in grouped.values():
        d = sorted(c.pop('distances'))
        c['distance'] = round(d[0],4)
        c['ranking_signal'] = round(sum(d[:min(3,len(d))])/min(3,len(d)),4)
        c['explanation'] = 'Ranked by similarity of resume passages to your query; review citations before deciding.'
        results.append(c)
    results.sort(key=lambda x:x['ranking_signal'])
    return results[:limit]

@router.post('/search')
def search_candidates(payload: SearchRequest):
    return {'query':payload.query, 'results':_rank(payload.query,payload.limit),
            'ranking_note':'Lower distance indicates closer embedding similarity. This is not a hiring score.'}

@router.post('/team-plan')
def team_plan(payload: TeamRequest):
    candidates = _rank(payload.requirements, min(40, max(12,payload.team_size*5)))
    # Extract explicit technical requirements; deterministic and transparent.
    skill_catalog = ['Java','Spring Boot','Microservices','REST APIs','PostgreSQL','MySQL',
        'RabbitMQ','Kafka','Docker','Kubernetes','AWS','Azure','Redis','SQL','Python',
        'FastAPI','React','Angular','System Design','Security','OAuth2','JWT',
        'CI/CD','Terraform','Testing','Performance','Monitoring','LangGraph','RAG']
    requested = [s for s in skill_catalog if re.search(r'(?<!\w)'+re.escape(s)+r'(?!\w)',payload.requirements,re.I)]
    # Select using marginal coverage first; semantic ranking breaks ties.
    chosen=[]; covered=set(); pool=candidates[:]
    while pool and len(chosen)<payload.team_size:
        def match(c):
            body=' '.join(e['content'] for e in c['evidence'])
            return {s for s in requested if re.search(r'(?<!\w)'+re.escape(s)+r'(?!\w)',body,re.I)}
        pool.sort(key=lambda c:(-len(match(c)-covered),c['ranking_signal']))
        item=pool.pop(0); found=match(item)
        item={**item,'evidenced_skills':sorted(found),'new_coverage':sorted(found-covered)}
        covered.update(found);chosen.append(item)
    return {'requirements':requested,'team':chosen,'covered_skills':sorted(covered),
        'unverified_skills':sorted(set(requested)-covered),
        'note':'Planning aid only. Coverage means a term appears in retrieved passages, not verified proficiency. Human review required.'}
