"""Transparent resume readiness estimate. Not an official ATS score."""
import re
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from app.db.store import get_candidate_detail
router=APIRouter(prefix='/resume-intelligence',tags=['Resume Intelligence'])
class ResumeReview(BaseModel):
    job_description: str = Field(default='',max_length=12000)
    target_role: str = Field(default='',max_length=120)
    target_technology: str = Field(default='',max_length=100)
    experience_level: str = Field(default='mid',max_length=30)
    ai_suggestions: bool = False
SKILLS=['java','spring boot','microservices','rest api','postgresql','mysql','sql','docker','kubernetes','aws','rabbitmq','kafka','redis','python','fastapi','react','javascript','typescript','junit','mockito','oauth2','jwt','system design','ci/cd','agile','git','azure','spring security','hibernate','c#','.net','asp.net','go','golang','rust','node.js','express','nestjs','angular','vue','next.js','html','css','tailwind','flutter','dart','swift','kotlin','android','ios','react native','pytorch','tensorflow','pandas','scikit-learn','machine learning','deep learning','llm','rag','langchain','pyspark','spark','airflow','dbt','snowflake','bigquery','power bi','tableau','excel','sap','salesforce','apex','terraform','ansible','linux','devops','security','penetration testing','mongodb','elasticsearch','graphql','php','laravel','ruby','rails','selenium','playwright','cypress','figma','ui/ux','product management','data engineering','data science','qa automation','c++','embedded systems']
def present(term,text):
    return bool(re.search(r'(?<!\w)'+re.escape(term)+r'(?!\w)',text,re.I))
@router.post('/candidates/{candidate_id}/review')
def review_resume(candidate_id:str,payload:ResumeReview):
    try: candidate=get_candidate_detail(candidate_id)
    except Exception as exc: raise HTTPException(400,'Invalid candidate ID') from exc
    if not candidate: raise HTTPException(404,'Candidate not found or expired')
    text='\n'.join(str(c.get('content','')) for c in candidate.get('chunks',[]))
    low=text.lower(); suggestions=[]
    sections={'Experience':bool(re.search(r'\b(experience|employment|work history)\b',low)),
              'Education':bool(re.search(r'\b(education|university|degree|b\.?tech|bachelor)\b',low)),
              'Skills':bool(re.search(r'\b(skills|technologies|tech stack)\b',low)),
              'Projects':bool(re.search(r'\b(projects?|implementations?)\b',low))}
    structure=round(sum(sections.values())/len(sections)*35)
    if not sections['Experience']:suggestions.append({'priority':'high','title':'Add a clearly labeled Experience section','reason':'Recruiters and parsers need to locate work history quickly.'})
    if not sections['Skills']:suggestions.append({'priority':'high','title':'Add a dedicated Skills section','reason':'Group technologies by language, framework, database, and tools.'})
    if not sections['Projects']:suggestions.append({'priority':'medium','title':'Describe projects and responsibilities','reason':'Explain what you built, your role, and the outcome.'})
    if not sections['Education']:suggestions.append({'priority':'medium','title':'Clarify education','reason':'Include degree, institution, and graduation information where relevant.'})
    bullets=len(re.findall(r'(?:^|\n)\s*[-•*]\s+',text))
    quantified=len(re.findall(r'\b\d+(?:\.\d+)?\s*(?:%|percent|ms|seconds|hours|days|users|requests|services|x|times)\b',low))
    impact=min(30,quantified*6+min(bullets,6)*2)
    if quantified==0:suggestions.append({'priority':'high','title':'Quantify impact with truthful metrics','reason':'Add measured improvements in latency, throughput, reliability, cost, or delivery where available; do not invent numbers.'})
    if bullets<3:suggestions.append({'priority':'medium','title':'Use concise accomplishment bullets','reason':'Use action + technology + measurable outcome when supported by evidence.'})
    formatting=15 if 350<=len(text)<=18000 else (8 if len(text)>100 else 0)
    if formatting<15:suggestions.append({'priority':'medium','title':'Review resume length and extraction','reason':'The indexed text may be too short or unusually long. Verify the PDF is text-selectable and sections are readable.'})
    jd=payload.job_description.strip().lower(); required=[x for x in SKILLS if present(x,jd)]
    matched=[x for x in required if present(x,low)]; missing=[x for x in required if x not in matched]
    detected_skills=[x for x in SKILLS if present(x,low)]
    jd_points=round(20*len(matched)/len(required)) if required else None
    job_match_score=round(100*len(matched)/len(required)) if required else None
    if missing:suggestions.append({'priority':'high','title':'Address job-description keyword gaps','reason':'Only include missing skills if the candidate genuinely has them: '+', '.join(missing[:10])})
    score=structure+impact+formatting+(jd_points if jd_points is not None else 0)
    max_score=100 if jd_points is not None else 80
    if jd and not required:suggestions.append({'priority':'medium','title':'Review job-specific alignment manually','reason':'No skills from the supported keyword vocabulary were detected in the job description.'})
    # Optional AI feedback is advisory and never changes the deterministic score.
    ai_feedback=[]; ai_error=None
    if payload.ai_suggestions:
        try:
            from pydantic import BaseModel as _BM, Field as _Field
            from app.core.gemini import generate_json
            class _Advice(_BM):
                suggestions: list[str] = _Field(default_factory=list)
            prompt=(f'You are an expert CV coach. Target role: {payload.target_role or "general"}. '
                    f'Technology: {payload.target_technology or "any"}. Level: {payload.experience_level}. '
                    'Give 3 to 5 specific, truthful, practical resume improvement suggestions. '
                    'Do not invent achievements, employers, skills or experience. '
                    f'Job description: {payload.job_description[:3500]}\n'
                    f'Resume extracted text: {text[:8500]}')
            ai_feedback=generate_json(prompt,_Advice).suggestions[:5]
        except Exception as exc:
            ai_error=f'AI suggestions unavailable ({type(exc).__name__}); rule-based advice remains available.'
    strengths=[{'title':name,'detail':'Section identified in extracted resume text'} for name,found in sections.items() if found]
    if quantified:strengths.append({'title':'Quantified outcomes','detail':f'{quantified} measurable references detected; verify their context.'})
    if matched:strengths.append({'title':'Job keyword alignment','detail':f'{len(matched)} of {len(required)} detected technical keywords appear in the resume.'})
    priority_order={'high':0,'medium':1,'low':2}
    suggestions.sort(key=lambda item:priority_order.get(item['priority'],3))
    return {'strengths':strengths,'job_match_score':job_match_score,'job_match_label':'Keyword coverage estimate, not a validated competency or hiring score',
       'coverage':{'matched':len(matched),'required':len(required),'missing':len(missing)},'target_role':payload.target_role,'target_technology':payload.target_technology,
       'experience_level':payload.experience_level,'ai_suggestions':ai_feedback,'ai_warning':ai_error,
       'candidate_id':candidate_id,'candidate_name':candidate['name'],'estimated_score':round(score/max_score*100),
       'score_label':'Heuristic resume readiness estimate (not an official ATS score)',
       'components':{'section_structure':{'earned':structure,'possible':35},'impact_and_bullets':{'earned':impact,'possible':30},
         'text_extractability_proxy':{'earned':formatting,'possible':15},'job_keyword_coverage':{'earned':jd_points,'possible':20 if jd_points is not None else 0}},
       'matched_keywords':matched,'detected_skills':detected_skills,'missing_keywords':missing,'sections_detected':sections,'suggestions':suggestions,
       'limitations':['Keyword matching does not verify competence or experience.','PDF visual layout, tables, font, contact details and true ATS parser compatibility are not assessed.','The score is a transparent heuristic, not a prediction of hiring success.']}
