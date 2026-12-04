'use strict';
const $ = id => document.getElementById(id);
const stages = [['started','Job Analyst'],['job_analyzed','Evidence Retriever'],['evidence_retrieved','Candidate Evaluator'],['evaluated','Interview Planner'],['interview_planned','Human Approval'],['approval_recorded','Outreach Agent'],['completed','Completed']];
let candidateIds = [], current = null, busy = false;
const make = (tag, text, className) => { const el=document.createElement(tag); if(text!==undefined && text!==null) el.textContent=String(text); if(className) el.className=className; return el; };
const clear = id => $(id).replaceChildren();
const msg = (id,text,error=false) => { $(id).textContent=text; $(id).classList.toggle('error',error); };
async function api(path, options={}) { const r=await fetch(path,options); const text=await r.text(); let data; try{data=JSON.parse(text)}catch{data={detail:text}}; if(!r.ok) throw Error(typeof data.detail==='string'?data.detail:JSON.stringify(data.detail||data)); return data; }
function setBusy(value){busy=value; ['uploadBtn','startBtn','approveBtn','rejectBtn','loadBtn','refreshBtn','historyBtn','browseCandidates'].forEach(id=>$(id).disabled=value); if(!value) updateApproval();}
async function health(){try{const d=await api('/health');$('health').textContent='● API connected';$('health').classList.remove('bad')}catch(e){$('health').textContent='● API unavailable';$('health').classList.add('bad')}}
function addCandidate(data){const id=data.id||data.candidate_id; if(!id) throw Error('Upload succeeded but response did not include candidate ID'); if(!candidateIds.includes(id))candidateIds.push(id); $('candidateCount').textContent=String(candidateIds.length);const el=make('div',null,'candidate');const info=make('div');info.append(make('strong',data.name||$('candidateName').value),make('small',data.filename||$('resumeFile').files[0]?.name||id));el.append(info,make('span','Indexed','chip'));$('candidateList').append(el);loadCandidates().catch(()=>{});}
const uploadToggle=$('toggleUploadForm');
function setUploadVisible(visible){
 $('uploadForm').hidden=!visible;
 uploadToggle.setAttribute('aria-expanded',String(visible));
 uploadToggle.textContent=visible?'× Cancel upload':'＋ Upload CV';
 if(visible)$('candidateName').focus();
}
uploadToggle.addEventListener('click',()=>setUploadVisible($('uploadForm').hidden));
$('uploadForm').addEventListener('submit',async e=>{
 e.preventDefault();setBusy(true);
 const output=$('instantResumeReport');output.replaceChildren();output.hidden=false;
 msg('uploadMessage','Uploading CV and preparing your resume analysis…');
 try{
  const fd=new FormData();fd.append('name',$('candidateName').value.trim());fd.append('file',$('resumeFile').files[0]);
  const uploaded=await api('/candidates/upload',{method:'POST',body:fd});addCandidate(uploaded);
  const id=uploaded.candidate_id||uploaded.id;
  msg('uploadMessage','Resume indexed. Calculating ATS readiness and CV improvements…');
  const data=await api('/resume-intelligence/candidates/'+encodeURIComponent(id)+'/review',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({ai_suggestions:true})
  });
  output.append(make('h3','Resume analysis · '+(data.candidate_name||'Candidate')));
  const summary=make('p','ATS readiness, CV strengths, detected skills and priority improvements — generated from your uploaded resume.','muted');
  output.append(summary);renderDetailedResumeReport(data,output);
  const actions=make('div',null,'button-row');
  actions.append(profileAction('View full candidate profile',async()=>{navigate('candidates');await loadCandidates();await viewCandidate(id)},'primary-btn'));
  output.append(actions);
  msg('uploadMessage','Analysis complete. No job description needed for this general CV review.');
  $('uploadForm').reset();setUploadVisible(false);
 }catch(err){
  msg('uploadMessage','Upload or analysis failed: '+err.message,true);
  if(!output.children.length)output.append(make('p','If the resume was uploaded, open its profile and select Resume & ATS Coach to retry.','muted'));
 }finally{setBusy(false)}
});
$('workflowForm').addEventListener('submit',async e=>{e.preventDefault();if(!candidateIds.length){msg('workflowMessage','Select a candidate from Candidates → View Candidate → Journey & history, then start a role-specific evaluation there.',true);navigate('candidates');return;}setBusy(true);msg('workflowMessage','Running agents. This may take a minute…');try{const data=await api('/workflows/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({job_description:$('jobDescription').value,candidate_ids:candidateIds})});render(data);msg('workflowMessage','Workflow created: '+data.workflow_id);await loadHistory();}catch(err){msg('workflowMessage',err.message,true)}finally{setBusy(false)}});
async function loadWorkflow(){const id=$('workflowId').value.trim();if(!id){msg('workflowMessage','Enter a workflow ID first.',true);return;}setBusy(true);try{const data=await api('/workflows/'+encodeURIComponent(id));render(data);await loadHistory();msg('workflowMessage','Workflow loaded.');}catch(err){msg('workflowMessage',err.message,true)}finally{setBusy(false)}}
$('loadBtn').addEventListener('click',loadWorkflow);$('refreshBtn').addEventListener('click',loadWorkflow);
function render(data){current=data;$('workflowId').value=data.workflow_id;$('statusStat').textContent=data.status.replaceAll('_',' ');const s=data.state||{};$('candidateCount').textContent=String((s.candidate_ids||candidateIds).length);$('requirementCount').textContent=String((s.job_requirements||[]).length||'—');$('reviewStat').textContent=data.status==='waiting_for_approval'?'Pending':s.approval?.decision||'—';renderStages(s.stage,data);renderRequirements(s.job_requirements||[]);renderEvaluations(s);renderInterviews(s.interview_plans||{});renderOutreach(s.outreach_results);updateApproval();}
function renderStages(stage,data){clear('agentSteps');const currentIndex=stages.findIndex(x=>x[0]===stage);const doneIndex=currentIndex<0?0:currentIndex;stages.slice(0,6).forEach((item,i)=>{const el=make('div',null,'step '+(i<doneIndex?'done':'pending'));el.append(make('span',(i+1)+'. '+item[1]),make('span',i<doneIndex?'✓ Done':i===doneIndex?'● Next':'Pending','state'));$('agentSteps').append(el)});}
function renderRequirements(req){clear('requirements');if(!req.length)return;const card=make('div',null,'result-card');card.append(make('h3','Extracted job requirements'));const tags=make('div',null,'tags');req.forEach(x=>tags.append(make('span',x,'tag')));card.append(tags);$('requirements').append(card)}
function renderEvaluations(s){clear('evaluations');Object.entries(s.evaluations||{}).forEach(([id,ev])=>{const card=make('div',null,'result-card');card.append(make('h3','Candidate evaluation · '+(ev.name||id)));const supported=make('div',null,'tags');(ev.supported_skills||[]).forEach(x=>supported.append(make('span','✓ '+x,'tag good')));card.append(make('p','Supported skills'),supported);const missing=make('div',null,'tags');(ev.missing_or_unclear_skills||[]).forEach(x=>missing.append(make('span','? '+x,'tag warn')));card.append(make('p','Missing or unclear evidence'),missing,make('p',ev.summary||''));const evidence=(s.evidence||{})[id]||[];if(evidence.length){const details=make('details',null,'evidence');details.append(make('summary','View '+evidence.length+' cited resume passages'));evidence.forEach(x=>{const box=make('div');box.append(make('small','Page '+(x.page_number??'?')+' · Chunk '+x.chunk_id));box.append(make('pre',x.content||''));details.append(box)});card.append(details)}$('evaluations').append(card)})}
function renderInterviews(plans){clear('interviews');Object.entries(plans).forEach(([id,questions])=>{const card=make('div',null,'result-card');card.append(make('h3','Interview plan · '+questions.length+' questions'));questions.forEach((q,i)=>card.append(make('div',(i+1)+'. '+q,'question')));$('interviews').append(card)})}
function updateApproval(){const waiting=current?.status==='waiting_for_approval';$('approveBtn').disabled=busy||!waiting;$('rejectBtn').disabled=busy||!waiting;clear('approvalInfo');if(!current){$('approvalInfo').append(make('div','No workflow awaiting approval.','empty'));return;}if(waiting){const candidates=current.state?.candidates||[];$('approvalInfo').append(make('p','Review complete. Select a candidate for simulated outreach:'));const select=make('select');select.id='approvalCandidate';select.style.cssText='width:100%;margin-top:12px;background:#0d1522;border:1px solid #344158;color:#f3f6ff;padding:12px;border-radius:10px';candidates.forEach(c=>{const opt=make('option',(c.name||c.id)+' · '+c.id);opt.value=c.id;select.append(opt)});$('approvalInfo').append(select)}else $('approvalInfo').append(make('div','Status: '+current.status,'empty'));}
async function decide(decision){if(!current)return;const id=current.workflow_id;const candidate=$('approvalCandidate')?.value||null;if(decision==='approve'&&!candidate){msg('approvalMessage','Choose a candidate first.',true);return;}setBusy(true);msg('approvalMessage','Recording '+decision+' decision…');try{const data=await api('/workflows/'+encodeURIComponent(id)+'/resume',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision,candidate})});render(data);msg('approvalMessage','Decision recorded. Workflow status: '+data.status);await loadHistory()}catch(err){msg('approvalMessage',err.message,true)}finally{setBusy(false)}}
$('approveBtn').addEventListener('click',()=>decide('approve'));$('rejectBtn').addEventListener('click',()=>decide('reject'));
function renderOutreach(result){clear('outreach');if(!result)return;const card=make('div',null,'result-card');card.append(make('h3','Outreach result'),make('p',result.message||JSON.stringify(result)));$('outreach').append(card)}
async function loadHistory(){if(!current)return;try{const rows=await api('/workflows/'+encodeURIComponent(current.workflow_id)+'/history');clear('historyList');rows.forEach(item=>{const card=make('div',null,'history-item');card.append(make('strong',item.stage||'Initial checkpoint'),make('small',(item.created_at||'')+' · Next: '+(item.next_nodes||[]).join(', ')));$('historyList').append(card)});if(!rows.length)$('historyList').append(make('div','No checkpoints found.','empty'));}catch(err){$('historyList').textContent='History unavailable: '+err.message}}
$('historyBtn').addEventListener('click',loadHistory);health();

// Candidate directory and profile: database-backed, not limited to current workflow.
let allCandidates = [];
let candidateDecisionRows = [];
const candidateDecisionLabels={shortlist:"SELECTED",hire:"HIRED",reject:"REJECTED",hold:"ON HOLD",approve:"APPROVED FOR INTERVIEW"};
function decisionBadgeFor(record){if(!record)return null;const decision=record.final_decision||(record.approval==='reject'?'reject':record.approval);if(!decision)return null;return make("span",candidateDecisionLabels[decision]||decision.toUpperCase(),"pipeline-status-badge pipeline-status-"+({shortlist:"selected",hire:"hired",reject:"rejected",hold:"hold",approve:"approved"}[decision]||"pending"))}
function candidateDecisionRecords(id){return candidateDecisionRows.filter(r=>r.candidate_id===id)}
function candidateDecisionSummary(parent,id){for(const record of candidateDecisionRecords(id)){const line=make("div",null,"candidate-decision-line");line.append(make("small",record.job_title+" · "));const badge=decisionBadgeFor(record);if(badge)line.append(badge);else line.append(make("small","Evaluation pending"));parent.append(line)}}
let candidateFilter = "new";
let candidateSort = "recent", candidatePeriod = "all", selectedSearchTerm = "";
function renderCandidateDirectory(){
  const term = $('candidateSearch').value.trim().toLocaleLowerCase();
  let rows = allCandidates.filter(c => candidateFilter === 'active' || candidateFilter === 'new' || c.status === candidateFilter).filter(c =>
    [c.name, c.filename].some(value => String(value || '').toLocaleLowerCase().includes(term))
  );
  if(candidatePeriod!=='all'){const cutoff=Date.now()-Number(candidatePeriod)*86400000;rows=rows.filter(c=>new Date(c.created_at).getTime()>=cutoff)}
  rows.sort((a,b)=>candidateSort==='name'?String(a.name).localeCompare(String(b.name)):candidateSort==='oldest'?new Date(a.created_at)-new Date(b.created_at):new Date(b.created_at)-new Date(a.created_at));
  const root = $('candidateDirectory'); root.replaceChildren();
  $('candidateSearchCount').textContent = `${rows.length} ${candidateFilter.replace("_"," ")} candidates`;
  if (!allCandidates.length) {
    root.append(make('div','No candidates uploaded yet.','empty')); return;
  }
  if (!rows.length) {
    root.append(make('div','No candidates match your search. Try a different name or filename.','empty')); return;
  }
  rows.forEach(c => {
    const item = make('div',null,'candidate'); const info = make('div');
    info.append(make('strong',c.name || 'Unnamed candidate'),
      make('small',(c.filename || 'Unknown file')+' · '+(c.chunk_count ?? 0)+' resume passages'));
    candidateDecisionSummary(info,c.id);
    const btn = make('button','View Candidate','btn secondary-btn'); btn.type='button';
    btn.addEventListener('click',()=>viewCandidate(c.id));
    item.append(info,btn);
    const rejected=candidateDecisionRecords(c.id).filter(r=>r.final_decision==='reject'||(!r.final_decision&&r.approval==='reject'));
    for(const record of rejected){const retry=make('button','↻ Re-evaluate · '+record.job_title,'btn secondary-btn');retry.type='button';retry.onclick=async()=>{
      if(!confirm('Re-evaluate '+c.name+' for '+record.job_title+'? Previous decisions stay in history.'))return;
      try{await api('/hiring/jobs/'+encodeURIComponent(record.job_id)+'/candidates/'+encodeURIComponent(c.id)+'/reevaluation',{method:'POST'});
      const jobs=await api('/hiring/jobs');const job=jobs.find(j=>j.id===record.job_id);if(!job)throw Error('Saved job not found');
      pipeline.job={id:job.id,role:job.title,jd:job.description,years:job.min_years,config:job.job_config};pipeline.selected.clear();pipeline.selected.add(c.id);pipeline.journeys.clear();pipeline.forceReevaluation=c.id;pipelineSave();
      $('pipelineRoleSummary').textContent=job.title+' · '+job.min_years+'+ years';pipelineScreenRender();pipelineStep(3);navigate('pipeline');
      }catch(err){alert('Cannot re-evaluate: '+err.message)};
    };item.append(retry)}
    root.append(item);
  });
}
async function loadCandidates(){
  allCandidates = await api('/candidates');
  try{candidateDecisionRows=await api('/hiring/candidate-decision-directory')}catch(err){console.warn('Job decisions unavailable',err);candidateDecisionRows=[]}
  renderCandidateDirectory();
  renderSelectedDirectory();
}
$('candidateSearch').addEventListener('input',renderCandidateDirectory);
document.querySelectorAll('[data-candidate-filter]').forEach(btn=>btn.addEventListener('click',()=>{candidateFilter=btn.dataset.candidateFilter;document.querySelectorAll('[data-candidate-filter]').forEach(b=>b.classList.toggle('active',b===btn));renderCandidateDirectory();}));
function renderSelectedDirectory(){
 const root=$('selectedDirectory');root.replaceChildren();
 const selectedRecords=candidateDecisionRows.filter(r=>['shortlist','hire'].includes(r.final_decision));
 const selected=selectedRecords.map(r=>({record:r,candidate:allCandidates.find(c=>c.id===r.candidate_id)})).filter(x=>x.candidate&&[x.candidate.name,x.candidate.filename,x.record.job_title].some(v=>String(v||'').toLowerCase().includes(selectedSearchTerm)));
 $('selectedCount').textContent=selected.length+' selected for jobs';
 if(!selected.length){root.append(make('div','No candidates shortlisted or hired yet. Save a Shortlist or Hire decision from the interview workflow.','empty'));return}
 selected.forEach(({record:r,candidate:c})=>{const row=make('div',null,'candidate');const info=make('div');info.append(make('strong',c.name),make('small',c.filename+' · '+r.job_title+' · '+(r.job_config?.technology_stack||r.job_config?.stack||r.job_id.slice(0,8))));const badge=decisionBadgeFor(r);if(badge)info.append(badge);if(r.decision_notes)info.append(make('small','Decision: '+r.decision_notes));const btn=make('button','View Candidate','btn secondary-btn');btn.onclick=()=>{navigate('selected');viewCandidate(c.id)};row.append(info,btn);root.append(row)});
}
async function changeCandidateStatus(id,status){
 const key=$('adminKey').value.trim();if(!key){navigate('admin');adminResult('Enter admin API key, then return to the candidate profile.',true);return;}
 if(!confirm(status==='selected'?'Finalize selection and close this candidate journey? They will move to Selected Candidates and leave all active queues.':'Move this candidate to '+status.replace('_',' ')+'?'))return;
 try{await api('/candidates/'+encodeURIComponent(id)+'/status',{method:'PATCH',headers:{'Content-Type':'application/json','X-Admin-Key':key},body:JSON.stringify({status})});candidateIds=candidateIds.filter(x=>x!==id||status!=='selected');await loadCandidates();if(status==='selected'){navigate('selected');await viewCandidate(id)}else{navigate('candidates');await viewCandidate(id)}}catch(e){msg('uploadMessage',e.message,true)}
}
async function deleteCandidateNow(id,name){
 const key=$('adminKey').value.trim();if(!key){navigate('admin');adminResult('Enter admin API key to delete candidates.',true);return;}
 if(!confirm('Permanently delete '+name+' and all indexed resume passages?'))return;
 // A single explicit confirmation is sufficient; no repeated DELETE typing.
 try{await api('/admin/candidates/'+encodeURIComponent(id),{method:'DELETE',headers:{'X-Admin-Key':key}});candidateIds=candidateIds.filter(x=>x!==id);$('candidateProfile').hidden=true;await loadCandidates();adminResult('Candidate deleted from primary database. Checkpoint and backup erasure is not included.');}catch(e){adminResult(e.message,true)}
}


// Phase 4.4: interactive, evidence-first candidate workspace.
let openProfileId = null;
function formatDate(value){if(!value)return 'Not available';const d=new Date(value);return Number.isNaN(d.getTime())?'Not available':d.toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});}
function profileTabButton(label,pane,active=false){const b=make('button',label,'profile-tab'+(active?' active':''));b.type='button';b.onclick=()=>{document.querySelectorAll('#candidateProfile .profile-tab').forEach(x=>x.classList.remove('active'));document.querySelectorAll('#candidateProfile .profile-pane').forEach(x=>x.hidden=true);b.classList.add('active');pane.hidden=false};return b;}
function profileMetric(label,value){const el=make('div',null,'profile-metric');el.append(make('small',label),make('strong',value));return el;}
function profileAction(text,callback,kind='secondary-btn'){const b=make('button',text,'btn '+kind);b.type='button';b.onclick=callback;return b;}
function buildPassage(chunk,term=''){
  const wrap=make('article',null,'profile-passage');
  const header=make('div',null,'profile-passage-header');
  header.append(make('strong','Page '+chunk.page_number+' · Passage '+(chunk.chunk_index+1)));
  const copy=profileAction('Copy',()=>navigator.clipboard?.writeText(chunk.content||''),'secondary-btn');
  header.append(copy);wrap.append(header);
  const text=chunk.content||'';
  const content=make('p',null,'profile-passage-text');
  if(term){const low=text.toLocaleLowerCase(),needle=term.toLocaleLowerCase();let at=0,index;while((index=low.indexOf(needle,at))>=0){content.append(document.createTextNode(text.slice(at,index)));content.append(make('mark',text.slice(index,index+term.length)));at=index+term.length;}content.append(document.createTextNode(text.slice(at)));}
  else content.textContent=text;
  wrap.append(content);return wrap;
}
async function viewCandidate(id){
  openProfileId=id;
  const profile=$('candidateProfile');const selectedPage=$('page-selected');const candidatePage=$('page-candidates');if(selectedPage&&candidatePage){(allCandidates.find(x=>x.id===id)?.status==='selected'?selectedPage:candidatePage).append(profile)}profile.hidden=false;profile.replaceChildren(make('p','Loading candidate intelligence…'));
  try{
    const c=await api('/candidates/'+encodeURIComponent(id));
    if(openProfileId!==id)return;
    profile.replaceChildren();profile.classList.add('candidate-intelligence');
    const chunks=c.chunks||[],allText=chunks.map(x=>x.content||'').join(' ');
    const top=make('div',null,'profile-top');
    const heading=make('div');
    heading.append(make('div','CANDIDATE INTELLIGENCE / EVIDENCE-FIRST PROFILE','profile-eyebrow'),make('h2',c.name||'Unnamed candidate'),make('p',(c.filename||'Resume')+' · Uploaded '+formatDate(c.created_at)));
    const status=make('span',c.status==='selected'?'✓ SELECTED · CLOSED':(c.status||'new').replaceAll('_',' '),'profile-status status-'+(c.status||'new'));
    top.append(heading,status);profile.append(top);
    const metrics=make('div',null,'profile-metrics');
    metrics.append(profileMetric('Indexed passages',chunks.length),profileMetric('Resume pages',new Set(chunks.map(x=>x.page_number)).size),profileMetric('Profile status',(c.status||'new').replaceAll('_',' ')),profileMetric('Last status change',formatDate(c.status_updated_at)));
    profile.append(metrics);
    const actions=make('div',null,'profile-actions');
    if(c.status!=='selected')actions.append(profileAction('✦ Start candidate journey',()=>{document.getElementById('journeyStart')?.scrollIntoView({behavior:'smooth',block:'center'});},'primary-btn'));
    for(const [status,label] of [['new','Move to New'],['under_review','Move to Review'],['selected','★ Mark Selected']]){
      if(status!==c.status)actions.append(profileAction(label,()=>changeCandidateStatus(c.id,status),status==='selected'?'primary-btn':'secondary-btn'));
    }
    actions.append(profileAction('Delete candidate',()=>deleteCandidateNow(c.id,c.name),'danger-btn'));profile.append(actions);
    const nav=make('div',null,'profile-tabs');
    const overview=make('section',null,'profile-pane');
    const evidence=make('section',null,'profile-pane');evidence.hidden=true;
    const evaluation=make('section',null,'profile-pane');evaluation.hidden=true;
    const journey=make('section',null,'profile-pane');const ats=make('section',null,'profile-pane');ats.hidden=true;nav.append(profileTabButton('Journey & history',journey,true),profileTabButton('Overview',overview),profileTabButton('Resume explorer',evidence),profileTabButton('AI assessment',evaluation),profileTabButton('Resume & ATS Coach',ats));overview.hidden=true;profile.append(nav,journey,overview,evidence,evaluation,ats);renderResumeCoach(c,ats);await renderCandidateJourney(c,journey);
    const intro=make('div',null,'profile-callout');
    intro.append(make('strong','Resume intelligence, grounded in source text'),make('p','This view summarizes indexed resume evidence. Skill mentions are not proof of proficiency; review the original context before making hiring decisions.'));overview.append(intro);
    const skillTerms=['Java','Spring Boot','Microservices','REST API','RabbitMQ','Kafka','PostgreSQL','MySQL','Oracle','AWS','Docker','Kubernetes','Redis','SQL','Spring Security','OAuth2','JWT','Python','FastAPI','LangGraph','React','Azure','GCP','CI/CD','JUnit','Mockito','System Design'];
    const detected=skillTerms.filter(term=>new RegExp('(^|[^a-z0-9])'+term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?=$|[^a-z0-9])','i').test(allText));
    const skillTitle=make('h3','Technologies mentioned in the resume');overview.append(skillTitle);
    const chips=make('div',null,'profile-chips');
    if(!detected.length)chips.append(make('p','No predefined technology terms found in extracted text.'));
    detected.forEach(term=>{const b=make('button',term,'profile-skill');b.type='button';b.title='Find passages mentioning '+term;b.onclick=()=>{search.value=term;drawPassages();nav.children[2].click()};chips.append(b)});overview.append(chips);
    const excerpt=make('div',null,'profile-excerpt');
    excerpt.append(make('h3','Resume snapshot'),make('p',chunks.length?(chunks[0].content||'').slice(0,750):'No indexed resume text found.'));
    overview.append(excerpt);
    const workflow=current?.state||{};
    const ev=workflow.evaluations?.[id];
    const assessmentIntro=make('div',null,'profile-callout');
    assessmentIntro.append(make('strong','Workflow-linked AI assessment'),make('p',ev?'Showing the evaluation from the currently loaded workflow.':'No evaluation for this candidate is available in the currently loaded workflow. Load a relevant workflow in Mission Control to view its assessment.'));evaluation.append(assessmentIntro);
    if(ev){
      if(ev.summary)evaluation.append(make('p',ev.summary,'profile-assessment-summary'));
      for(const [title,values,cls] of [['Supported by evaluation',ev.supported_skills||[],'good'],['Missing or unclear evidence',ev.missing_or_unclear_skills||[],'warn']]){
        evaluation.append(make('h3',title));const row=make('div',null,'profile-chips');values.forEach(v=>row.append(make('span',v,'profile-skill '+cls)));if(!values.length)row.append(make('p','None reported'));evaluation.append(row);
      }
      const evChunks=workflow.evidence?.[id]||[];
      if(evChunks.length){evaluation.append(make('h3','Evidence cited by the agent'));evChunks.forEach(x=>evaluation.append(buildPassage(x)));}
      const questions=workflow.interview_plans?.[id]||[];
      if(questions.length){evaluation.append(make('h3','Suggested interview questions'));questions.forEach((q,i)=>evaluation.append(make('div',(i+1)+'. '+q,'profile-question')));}
    }
    const explorerHead=make('div',null,'profile-explorer-head');
    const textHead=make('div');textHead.append(make('h3','Resume evidence explorer'),make('p','Search within extracted PDF passages. Results show page references.'));
    const search=make('input');search.type='search';search.placeholder='Find a skill, employer, project, or keyword…';search.setAttribute('aria-label','Search candidate resume passages');
    explorerHead.append(textHead,search);evidence.append(explorerHead);
    const count=make('p',null,'profile-count'),list=make('div',null,'profile-passages');evidence.append(count,list);
    function drawPassages(){const term=search.value.trim();const matched=chunks.filter(x=>(x.content||'').toLocaleLowerCase().includes(term.toLocaleLowerCase()));count.textContent=matched.length+' of '+chunks.length+' indexed passages';list.replaceChildren();if(!matched.length)list.append(make('div','No resume passages match this search.','empty'));matched.forEach(x=>list.append(buildPassage(x,term)));}
    search.addEventListener('input',drawPassages);drawPassages();
    profile.scrollIntoView({behavior:'smooth',block:'start'});
  }catch(err){profile.replaceChildren(make('p','Unable to load candidate: '+err.message,'error'));}
}

$('browseCandidates').addEventListener('click',()=>loadCandidates().catch(err=>msg('uploadMessage',err.message,true)));
loadCandidates().catch(()=>{});

// Phase 4 — intelligence studio. Uses existing safe textContent-based rendering.
let lastSemanticResults=[];

function evidenceText(c){return (c.evidence||[])[0]?.content||'No supporting passage returned.'}
function buildIntelCard(c,i,mode='search'){
 const card=make('article',null,'intel-card');
 card.append(make('div',mode==='team'?'TEAM MEMBER '+(i+1):'DISCOVERY RANK '+(i+1),'rank'),make('h3',c.name||'Candidate'),make('p',c.filename||''));
 const note=make('div',mode==='team'?'Skills evidenced in retrieved passages':'Ranked using resume passage similarity — not a hiring score.','match-note');card.append(note);
 if(c.evidenced_skills?.length){const tags=make('div',null,'coverage');c.evidenced_skills.forEach(s=>tags.append(make('span',s)));card.append(tags)}
 const passage=make('div','Page '+(c.evidence?.[0]?.page_number??'?')+' · '+evidenceText(c).slice(0,240)+(evidenceText(c).length>240?'…':''),'evidence-preview');card.append(passage);
 const btn=make('button','View candidate →','btn secondary-btn');btn.type='button';btn.addEventListener('click',()=>{viewCandidate(c.candidate_id);navigate('candidates')});card.append(btn);return card;
}
$('semanticBtn').addEventListener('click',async()=>{
 const query=$('semanticQuery').value.trim();if(query.length<3){msg('semanticMessage','Enter at least 3 characters.',true);return}
 $('semanticBtn').disabled=true;msg('semanticMessage','Searching indexed resume evidence…');clear('semanticResults');
 try{const d=await api('/intelligence/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query,limit:12})});
 lastSemanticResults=d.results||[];msg('semanticMessage',lastSemanticResults.length+' candidates found · Ranked by semantic similarity, not suitability.');
 if(!lastSemanticResults.length)$('semanticResults').append(make('div','No indexed candidates found. Upload resumes first.','empty'));
 lastSemanticResults.forEach((c,i)=>$('semanticResults').append(buildIntelCard(c,i)));
 renderComparison();
 }catch(err){msg('semanticMessage',err.message,true)}finally{$('semanticBtn').disabled=false}
});
function renderComparison(){clear('comparisonResults');if(!lastSemanticResults.length){$('comparisonResults').append(make('div','Run a search to compare candidates.','empty'));return}
 lastSemanticResults.slice(0,3).forEach((c,i)=>{$('comparisonResults').append(buildIntelCard(c,i))});}
$('teamBtn').addEventListener('click',async()=>{
 const requirements=$('teamRequirements').value.trim();const team_size=Number($('teamSize').value);
 if(requirements.length<10){msg('teamMessage','Describe the project requirements.',true);return}
 $('teamBtn').disabled=true;msg('teamMessage','Analyzing evidence and assembling a complementary team…');clear('teamResults');
 try{const d=await api('/intelligence/team-plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requirements,team_size})});
 msg('teamMessage',d.team.length+' proposed team members · Human validation required.');
 const top=make('div',null,'result-card');top.append(make('h3','Team capability coverage'));
 const tags=make('div',null,'coverage');(d.covered_skills||[]).forEach(s=>tags.append(make('span','✓ '+s)));
 (d.unverified_skills||[]).forEach(s=>tags.append(make('span','? '+s,'missing')));top.append(tags,make('p',d.note));$('teamResults').append(top);
 const grid=make('div',null,'intelligence-grid');d.team.forEach((c,i)=>grid.append(buildIntelCard(c,i,'team')));$('teamResults').append(grid);
 }catch(err){msg('teamMessage',err.message,true)}finally{$('teamBtn').disabled=false}
});

// Phase 4.1: dedicated application workspaces.
const PAGE_IDS=['home','jobs','pipeline','overview','candidates','selected','discovery','team','comparison','evaluation','mission','approvals','admin'];
// Clean, shareable routes. Legacy #routes and tracking query strings are normalized.
const ROUTE_NAMES={jobs:'define-job',selected:'selected',pipeline:'pipeline',home:'',candidates:'candidates',admin:'admin'};
const NAME_BY_ROUTE=Object.fromEntries(Object.entries(ROUTE_NAMES).map(([key,value])=>[value,key]));
function routeFromUrl(){
 const legacy=window.location.hash.replace(/^#\/?/,'').trim();
 if(legacy){return PAGE_IDS.includes(legacy)?legacy:(NAME_BY_ROUTE[legacy]||'home');}
 const tail=window.location.pathname.replace(/\/+$/,'').replace(/^\/dashboard\/?/,'');
 return NAME_BY_ROUTE[tail]|| (PAGE_IDS.includes(tail)?tail:'home');
}
function canonicalPath(page){return '/dashboard/'+(ROUTE_NAMES[page]??page);}
function navigate(name,{updateUrl=true}={}){
 const page=PAGE_IDS.includes(name)?name:'home';
 PAGE_IDS.forEach(id=>{const el=$('page-'+id);if(el)el.hidden=id!==page;});
 document.querySelectorAll('[data-page]').forEach(a=>{a.classList.toggle('active',a.dataset.page===page);a.setAttribute('aria-current',a.dataset.page===page?'page':'false')});
 // Do not carry utm_source or other tracking parameters into internal navigation.
 if(updateUrl && window.location.pathname+window.location.search+window.location.hash!==canonicalPath(page)){
   history.pushState({page},'',canonicalPath(page));
 }
 if(page==='jobs'){$('pipelineJob').hidden=false;}
 if(page==='pipeline'){pipelineResetJobProgress();pipelineStep(2);pipelineLoadJobSuggestions();}
 window.scrollTo({top:0,behavior:'instant'});
}
document.querySelectorAll('[data-page]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();navigate(a.dataset.page)}));
document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.go)));
window.addEventListener('popstate',()=>navigate(routeFromUrl(),{updateUrl:false}));
window.addEventListener('hashchange',()=>navigate(routeFromUrl()));
// Initial route is applied after pipeline state is initialized.

// Phase 4.2 — Admin retention console. Key remains only in this tab's input.
function adminHeaders(){const key=$('adminKey').value.trim();if(!key)throw Error('Enter admin API key first.');return {'X-Admin-Key':key}}
async function adminApi(path,options={}){return api('/admin'+path,{...options,headers:{...adminHeaders(),...(options.headers||{})}})}
function adminPolicy(){return {retention_days:Number($('retentionDays').value),notify_before_days:Number($('notifyDays').value),auto_delete:$('autoDelete').checked}}
function adminResult(message,error=false){msg('adminMessage',message,error)}
$('loadPolicy').addEventListener('click',async()=>{try{const p=await adminApi('/retention-policy');$('retentionDays').value=p.retention_days;$('notifyDays').value=p.notify_before_days;$('autoDelete').checked=p.auto_delete;adminResult('Current policy loaded.')}catch(e){adminResult(e.message,true)}});
$('previewRetention').addEventListener('click',async()=>{try{const r=await adminApi('/retention-policy/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(adminPolicy())});$('retentionPreview').textContent=`${r.affected_count} candidate(s) already past the proposed expiration date.`;adminResult('Preview complete. No records deleted.')}catch(e){adminResult(e.message,true)}});
$('saveRetention').addEventListener('click',async()=>{try{const preview=await adminApi('/retention-policy/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(adminPolicy())});if(!confirm(`Save retention policy? ${preview.affected_count} existing candidate(s) would be expired under this policy. Automatic deletion may remove them on the next worker run.`))return;await adminApi('/retention-policy',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(adminPolicy())});adminResult('Policy saved.')}catch(e){adminResult(e.message,true)}});
$('loadExpiring').addEventListener('click',async()=>{try{const r=await adminApi('/candidates/expiring');const root=$('expiringList');root.replaceChildren(make('h3',r.count+' expiring or expired candidates'));r.candidates.forEach(c=>{const item=make('div',null,'governance-record');item.append(make('strong',c.name||'Candidate'),make('small','Expires: '+new Date(c.expires_at).toLocaleString()));const btn=make('button','Delete now','btn danger-btn');btn.onclick=async()=>{if(!confirm('Permanently delete this candidate and their indexed resume passages?'))return;try{await adminApi('/candidates/'+encodeURIComponent(c.id),{method:'DELETE'});item.remove();await loadCandidates();adminResult('Candidate deleted. Historical workflow checkpoints may still contain candidate data.')}catch(e){adminResult(e.message,true)}};item.append(btn);root.append(item)});adminResult('Expiration list loaded.')}catch(e){adminResult(e.message,true)}});
async function adminCleanup(dry){try{if(!dry&&!confirm('Delete ALL expired candidates and indexed passages now? This cannot be undone.'))return;const r=await adminApi('/retention/cleanup?dry_run='+dry,{method:'POST'});adminResult(`Eligible: ${r.eligible}; deleted: ${r.deleted}; auto-delete: ${r.auto_delete}`);if(!dry)await loadCandidates()}catch(e){adminResult(e.message,true)}}
$('dryCleanup').addEventListener('click',()=>adminCleanup(true));$('runCleanup').addEventListener('click',()=>adminCleanup(false));
$('loadAudit').addEventListener('click',async()=>{try{const rows=await adminApi('/retention/audit');const root=$('retentionAudit');root.replaceChildren();rows.forEach(r=>root.append(make('div',`${r.event} · ${r.occurred_at} · ${r.candidate_id||'policy'}`,'governance-record')));if(!rows.length)root.append(make('div','No audit events yet.','empty'))}catch(e){adminResult(e.message,true)}});

// Admin manual deletion list includes all active candidate statuses.
$('loadAdminCandidates').addEventListener('click',async()=>{
 try{await loadCandidates();const root=$('adminCandidateDirectory');root.replaceChildren();allCandidates.forEach(c=>{const row=make('div',null,'candidate');const info=make('div');info.append(make('strong',c.name),make('small',(c.status||'new')+' · '+c.filename));const del=make('button','Delete','btn danger-btn');
  del.onclick = async () => {
    await deleteCandidateNow(c.id, c.name);
    await loadCandidates();
    // Rebuild the directory from confirmed database records.
    $('loadAdminCandidates').click();
};row.append(info,del);root.append(row)});if(!allCandidates.length)root.append(make('div','No active candidates.','empty'));}catch(e){adminResult(e.message,true)}
});

// Phase 4.5 — Candidate-specific, persisted evaluation journeys.
const journeyStages=[['started','Resume indexed'],['job_analyzed','Job analyzed'],['evidence_retrieved','Evidence retrieved'],['evaluated','AI evaluation'],['interview_planned','Questions generated'],['approval_recorded','Human decision'],['completed','Workflow completed']];
const journeyIndex=stage=>Math.max(0,journeyStages.findIndex(x=>x[0]===stage));
function journeyBadge(stage,status){return status==='failed'?'Failed':status==='waiting_for_approval'?'Awaiting approval':status==='completed'?'Completed':(journeyStages.find(x=>x[0]===stage)?.[1]||status||'Started');}
function journeySteps(stage,status){const box=make('div',null,'journey-steps');const active=journeyIndex(stage);journeyStages.forEach(([key,label],i)=>{const item=make('div',null,'journey-step '+(i<=active?'done':'upcoming')+(i===active?' now':''));item.append(make('span',i<active?'✓':String(i+1),'journey-number'),make('span',label));box.append(item)});return box;}
async function renderCandidateJourney(candidate,root){
 root.replaceChildren();const intro=make('div',null,'journey-hero');intro.append(make('span','AGENTIC RECRUITMENT PIPELINE','profile-eyebrow'),make('h3','One candidate. A complete, traceable journey.'),make('p','Assign a role, run the LangGraph agents, inspect the assessment and tailored questions, then make a human decision. Every evaluation is saved separately.'));root.append(intro);
 // Job criteria are configured only in Hiring Pipeline > Define Job.
 const history=make('div',null,'journey-history');root.append(history);
 await refreshCandidateJourneys(candidate,history,root);
 if(candidate.status!=='selected'){
  const hasEvaluated=history.querySelector('.journey-record[data-evaluated="true"]')!==null;
  const form=root.querySelector('#journeyStart');
  if(form){
   const controls=make('div',null,'journey-builder-toggle');
   const toggle=make('button',hasEvaluated?'＋ Evaluate for another job':'＋ Create job evaluation','btn secondary-btn');
   toggle.type='button';
   const hint=make('p',hasEvaluated?'Previous evaluations are saved below. Open the builder only to evaluate this candidate for another job.':'Create a role-specific evaluation when you are ready.','muted');
   controls.append(toggle,hint);
   form.before(controls);
   form.hidden=hasEvaluated;
   toggle.setAttribute('aria-expanded',String(!hasEvaluated));
   toggle.onclick=()=>{
    form.hidden=!form.hidden;
    toggle.setAttribute('aria-expanded',String(!form.hidden));
    toggle.textContent=form.hidden?(hasEvaluated?'＋ Evaluate for another job':'＋ Create job evaluation'):'× Hide job builder';
   };
  }
 }

}
async function refreshCandidateJourneys(candidate,history,root){
 history.replaceChildren(make('h3','Evaluation history'));
 try{
  const journeys=await api('/journeys/candidate/'+encodeURIComponent(candidate.id));
  if(!journeys.length){history.append(make('div','No evaluations yet. Assign a role above to begin the candidate journey.','journey-empty'));return;}
  for(const j of journeys){
   const card=make('article',null,'journey-record');if(j.evaluation)card.dataset.evaluated='true';const head=make('div',null,'journey-record-head');const identity=make('div');identity.append(make('strong',j.role_title),make('small',formatDate(j.created_at)+' · '+j.id.slice(0,8)));head.append(identity,make('span',journeyBadge(j.stage,j.status),'journey-pill'));card.append(head,journeySteps(j.stage,j.status));
   if(j.error)card.append(make('p','Evaluation failed: '+j.error,'error'));
   if(j.requirements?.length){const chips=make('div',null,'profile-chips');j.requirements.forEach(x=>chips.append(make('span',x,'profile-skill')));card.append(make('h4','Job requirements'),chips);}
   if(j.evaluation){const ev=j.evaluation;card.append(make('h4','Evidence-backed AI assessment'),make('p',ev.summary||'No summary available'));const chips=make('div',null,'profile-chips');(ev.supported_skills||[]).forEach(x=>chips.append(make('span','✓ '+x,'profile-skill good')));(ev.missing_or_unclear_skills||[]).forEach(x=>chips.append(make('span','? '+x,'profile-skill warn')));card.append(chips);}
   // Role-specific ATS analysis alongside the persisted AI evaluation.
   if(j.evaluation){
    const panel=make('details',null,'journey-details resume-report');panel.open=true;
    panel.append(make('summary','Resume intelligence · ATS estimate & improvement plan'));
    const content=make('div',null,'report-content');content.append(make('p','Calculating role-specific resume readiness…'));panel.append(content);card.append(panel);
    (async()=>{try{
      const data=await api('/resume-intelligence/candidates/'+encodeURIComponent(candidate.id)+'/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({job_description:j.job_description||'',target_role:j.role_title||'',ai_suggestions:false})});
      content.replaceChildren();renderDetailedResumeReport(data,content);
    }catch(err){content.replaceChildren(make('p','ATS analysis unavailable: '+err.message,'error'))}})();
   }
   if(j.questions?.length){const section=make('details',null,'journey-details');section.open=true;section.append(make('summary','Interview plan · '+j.questions.length+' tailored questions'));j.questions.forEach((q,i)=>section.append(make('p',(i+1)+'. '+q,'profile-question')));card.append(section);}
   if(j.questions?.length){const interview=make('details',null,'journey-details');interview.append(make('summary','Interview answers & human scoring'));const records=make('div');interview.append(records);const reload=async()=>{records.replaceChildren();try{const answers=await api('/hiring/journeys/'+encodeURIComponent(j.id)+'/answers');answers.forEach(a=>records.append(make('p',a.question+' — '+(a.status==='unanswered'?'UNANSWERED':a.answer)+' · '+(a.status==='unanswered'?'Not rated':(a.rating||'Unrated')+'/5')+(a.reviewer_notes?' · '+a.reviewer_notes:''),'profile-question')))}catch(e){records.append(make('p',e.message,'error'))}};await reload();const form=make('form');const select=make('select');j.questions.forEach(q=>{const opt=make('option',q);opt.value=q;select.append(opt)});const answer=make('textarea');answer.required=true;answer.placeholder='Candidate answer';const notes=make('textarea');notes.placeholder='Reviewer notes';const rating=make('select');for(const n of ['','1','2','3','4','5']){const opt=make('option',n||'Not rated');opt.value=n;rating.append(opt)}const save=make('button','Save interview answer','btn primary-btn');save.type='submit';form.append(field('Question',select),field('Candidate answer',answer),field('Reviewer notes',notes),field('Human rating (1–5)',rating),save);form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await api('/hiring/journeys/'+encodeURIComponent(j.id)+'/answers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:select.value,answer:answer.value,reviewer_notes:notes.value,rating:rating.value?Number(rating.value):null})});answer.value='';notes.value='';rating.value='';await reload()}catch(err){alert(err.message)}finally{save.disabled=false}};interview.append(form);card.append(interview)}
   {const final=make('details',null,'journey-details');final.append(make('summary','Final hiring decision & audit'));const records=make('div');final.append(records);const reload=async()=>{records.replaceChildren();try{const rows=await api('/hiring/journeys/'+encodeURIComponent(j.id)+'/decisions');rows.forEach(r=>records.append(make('p',r.decision.toUpperCase()+' · '+r.notes+' · '+formatDate(r.created_at),'profile-question')))}catch(err){records.append(make('p',err.message,'error'))}};await reload();const form=make('form');const decision=make('select');for(const v of ['shortlist','hold','reject','hire']){const opt=make('option',v);opt.value=v;decision.append(opt)}const notes=make('textarea');notes.required=true;notes.minLength=3;notes.placeholder='Reason for decision';const save=make('button','Record decision','btn secondary-btn');save.type='submit';form.append(field('Decision',decision),field('Decision rationale',notes),save);form.onsubmit=async e=>{e.preventDefault();if(!confirm('Record '+decision.value+' decision?'))return;save.disabled=true;try{await api('/hiring/journeys/'+encodeURIComponent(j.id)+'/decisions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:decision.value,notes:notes.value})});notes.value='';await reload()}catch(err){alert(err.message)}finally{save.disabled=false}};final.append(form);card.append(final)}
   if(j.evidence?.length){const evidence=make('details',null,'journey-details');evidence.append(make('summary','Inspect '+j.evidence.length+' retrieved resume passages'));j.evidence.forEach(x=>{const block=make('div',null,'journey-evidence');block.append(make('small','Resume page '+x.page_number),make('p',x.content||''));evidence.append(block)});card.append(evidence);}
   if(j.approval)card.append(make('p','Human decision: '+j.approval.decision,'journey-decision'));
   const actions=make('div',null,'journey-actions');const timelineBtn=make('button','View checkpoint timeline','btn secondary-btn');timelineBtn.onclick=async()=>{timelineBtn.disabled=true;try{const events=await api('/journeys/'+encodeURIComponent(j.id)+'/timeline');const target=make('div',null,'journey-timeline');events.forEach(e=>target.append(make('div',(e.stage||'checkpoint')+' · '+formatDate(e.created_at),'journey-event')));card.append(target);timelineBtn.remove();}catch(err){alert(err.message)}finally{timelineBtn.disabled=false}};actions.append(timelineBtn);
   if(j.status==='waiting_for_approval'){
    const review=make('div',null,'journey-review');review.append(make('strong','Human approval required'),make('p','Review the evidence and questions above before approving or rejecting simulated outreach. This does not mark the candidate as hired.'));
    for(const [decision,label,kind] of [['approve','Approve outreach','primary-btn'],['reject','Reject outreach','danger-btn']]){const btn=make('button',label,'btn '+kind);btn.onclick=async()=>{if(!confirm(label+' for '+candidate.name+'?'))return;btn.disabled=true;try{const data=await api('/workflows/'+encodeURIComponent(j.id)+'/resume',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision,candidate:decision==='approve'?candidate.id:null})});render(data);await refreshCandidateJourneys(candidate,history,root);}catch(err){alert(err.message)}finally{btn.disabled=false}};review.append(btn);}card.append(review);
   }
   if(j.status==='completed'){const open=make('button','Open in Mission Control','btn secondary-btn');open.onclick=async()=>{navigate('mission');$('workflowId').value=j.id;await loadWorkflow()};actions.append(open);}
   card.append(actions);history.append(card);
  }
 }catch(err){history.append(make('p','Unable to load candidate history: '+err.message,'error'));}
}

const TALENT_TECH_CATALOG={"Backend Engineering": ["Java / Spring Boot", "Python / FastAPI", "Node.js / TypeScript", "C# / .NET", "Go", "PHP / Laravel"], "Frontend Engineering": ["React / Next.js", "Angular", "Vue.js", "HTML / CSS / JavaScript"], "Full Stack": ["React + Node.js", "React + Python", "Angular + Java", "MERN Stack"], "Mobile Engineering": ["Android / Kotlin", "iOS / Swift", "Flutter / Dart", "React Native"], "Data & AI": ["Data Science / Python", "Machine Learning", "Generative AI / LLM / RAG", "Data Engineering / Spark", "Business Intelligence"], "Cloud & DevOps": ["AWS / Cloud Engineering", "Azure / Cloud Engineering", "Kubernetes / DevOps", "Terraform / Platform Engineering"], "Quality Engineering": ["QA Automation / Selenium", "API Testing", "Performance Testing"], "Cybersecurity": ["Application Security", "Cloud Security", "Security Operations"], "Enterprise & Product": ["Salesforce", "SAP", "Product Management", "UI / UX Design"], "Other": ["Custom technology / role"]};
function renderDetailedResumeReport(data,root){
 const heading=make('div',null,'report-score-grid');
 for(const [label,value,note] of [['Estimated ATS readiness',data.estimated_score,'Heuristic score'],['JD keyword match',data.job_match_score,'Detected keyword coverage']]){
  const item=make('div',null,'report-score-card');item.append(make('small',label),make('strong',value===null||value===undefined?'N/A':value+'/100'),make('small',note));heading.append(item);
 }
 root.append(heading);
 root.append(make('p','ATS readiness estimates resume structure, evidence and text extraction. JD match is only available when a job description is provided. Neither is an official employer ATS score.','ats-limit'));
 const breakdown=make('details',null,'journey-details');breakdown.append(make('summary','View scoring methodology'));
 Object.entries(data.components||{}).forEach(([key,val])=>{if(val.earned!==null)breakdown.append(make('p',key.replaceAll('_',' ')+' · '+val.earned+' / '+val.possible))});root.append(breakdown);
 const coverage=make('div',null,'report-columns');
 for(const [label,items,cls] of [['Skills detected in CV',data.detected_skills||data.matched_keywords||[],'good'],['JD keywords not found',data.missing_keywords||[],'warn']]){
  const box=make('div',null,'report-panel');box.append(make('h4',label));const tags=make('div',null,'profile-chips');
  if(items.length)items.forEach(x=>tags.append(make('span',x,'profile-skill '+cls)));
  else tags.append(make('p',label.startsWith('Skills')?'No skills from the supported vocabulary were detected.':'No missing keywords detected, or no JD keywords supplied.'));
  box.append(tags);coverage.append(box);
 }root.append(coverage);
 if(data.strengths?.length){root.append(make('h4','Resume strengths'));data.strengths.forEach(x=>{const item=make('div',null,'report-list-item');item.append(make('strong',x.title),make('p',x.detail));root.append(item)})}
 root.append(make('h4','Prioritized resume improvements'));
 if(!data.suggestions?.length)root.append(make('p','No rule-based issues detected. Review role-specific evidence and the original CV manually.'));
 (data.suggestions||[]).forEach((x,i)=>{const item=make('div',null,'report-list-item');item.append(make('strong',(i+1)+'. '+x.title+' · '+x.priority.toUpperCase()),make('p',x.reason));root.append(item)});
 if(data.ai_suggestions?.length){root.append(make('h4','AI CV coaching'));data.ai_suggestions.forEach(x=>root.append(make('p','• '+x,'report-list-item')))}
 (data.limitations||[]).forEach(x=>root.append(make('small',x,'ats-limit')));
}
function renderResumeCoach(candidate,root){
 root.replaceChildren();root.append(make('h3','Resume Intelligence · ATS Readiness Coach'));
 root.append(make('p','Get transparent resume feedback, job keyword coverage and evidence-based improvement suggestions. This is an estimated readiness score, not an official ATS result.'));
 const selectors=make('div',null,'talent-role-grid');
 const familyLabel=make('label','Career track');const family=make('select');Object.keys(TALENT_TECH_CATALOG).forEach(x=>{const o=make('option',x);o.value=x;family.append(o)});familyLabel.append(family);
 const techLabel=make('label','Technology / specialization');const tech=make('select');techLabel.append(tech);
 const levelLabel=make('label','Target seniority');const level=make('select');[['entry','Entry level'],['mid','Mid level'],['senior','Senior'],['lead','Lead / Architect']].forEach(([v,t])=>{const o=make('option',t);o.value=v;level.append(o)});level.value='senior';levelLabel.append(level);
 const roleLabel=make('label','Target role');const role=make('input');role.placeholder='e.g. Data Engineer, React Developer, Cloud Architect';roleLabel.append(role);
 const customLabel=make('label','Custom technology (optional)');const custom=make('input');custom.placeholder='Type any other technology';customLabel.append(custom);
 function updateTech(){tech.replaceChildren();TALENT_TECH_CATALOG[family.value].forEach(t=>{const o=make('option',t);o.value=t;tech.append(o)});role.value=tech.value==='Custom technology / role'?'':tech.value+' Engineer';}family.onchange=updateTech;tech.onchange=()=>{role.value=tech.value==='Custom technology / role'?'':tech.value+' Engineer';};updateTech();
 selectors.append(familyLabel,techLabel,levelLabel,roleLabel,customLabel);root.append(selectors);
 const aiLabel=make('label',null,'talent-ai-toggle');const ai=make('input');ai.type='checkbox';ai.checked=true;aiLabel.append(ai,document.createTextNode(' Include AI-generated CV improvement suggestions (OpenRouter)'));root.append(aiLabel);
 const label=make('label','Target job description (optional)');const jd=make('textarea');jd.rows=4;jd.placeholder='Paste a job description for role-specific keyword matching';label.append(jd);root.append(label);
 const btn=make('button','Analyze resume →','btn primary-btn');const result=make('div',null,'resume-coach-results');root.append(btn,result);
 btn.onclick=async()=>{btn.disabled=true;result.replaceChildren(make('p','Analyzing indexed resume…'));
 try{const data=await api('/resume-intelligence/candidates/'+encodeURIComponent(candidate.id)+'/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({job_description:jd.value,target_role:role.value.trim(),target_technology:custom.value.trim()||tech.value,experience_level:level.value,ai_suggestions:ai.checked})});result.replaceChildren();
 renderDetailedResumeReport(data,result);
 }catch(e){result.replaceChildren(make('p','Resume analysis failed: '+e.message,'error'))}finally{btn.disabled=false}};
}

// Candidate filters: active queue excludes selected profiles at every stage.
(function installCandidateFilters(){
 const tabs=document.querySelector('.candidate-tabs');if(tabs){
  const active=make('button','All active candidates','small-btn');active.type='button';active.dataset.candidateFilter='active';active.onclick=()=>{candidateFilter='active';tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b===active));renderCandidateDirectory()};tabs.prepend(active);
  const controls=make('div',null,'candidate-extra-filters');const sort=make('select');sort.setAttribute('aria-label','Sort candidates');[['recent','Newest first'],['oldest','Oldest first'],['name','Name A–Z']].forEach(([value,label])=>{const o=make('option',label);o.value=value;sort.append(o)});sort.onchange=()=>{candidateSort=sort.value;renderCandidateDirectory()};
  const period=make('select');period.setAttribute('aria-label','Filter candidates by upload date');[['all','Any upload date'],['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days']].forEach(([value,label])=>{const o=make('option',label);o.value=value;period.append(o)});period.onchange=()=>{candidatePeriod=period.value;renderCandidateDirectory()};controls.append(sort,period);tabs.after(controls);
 }
 const selected=$('selectedDirectory');if(selected){const field=make('input');field.type='search';field.placeholder='Search selected candidates by name or filename…';field.setAttribute('aria-label','Search selected candidates');field.oninput=()=>{selectedSearchTerm=field.value.trim().toLowerCase();renderSelectedDirectory()};selected.before(field)}
})();

// Guided hiring pipeline: reuses the existing upload, resume-intelligence and journey APIs.
// Job configuration and selection are browser-local drafts; completed evaluations persist in backend journeys.
const pipeline={job:null,selected:new Set(),journeys:new Map(),highestStep:2};
// An interview/evaluation is never transferable between different job IDs.
function pipelineResetJobProgress(){pipeline.selected.clear();pipeline.journeys.clear();pipeline.highestStep=2;pipeline.forceReevaluation=null;$('pipelineReviewNext').hidden=true;}
let pipelineCandidateRenderVersion=0;
function pipelineClearSelectionMessage(){const el=$('pipelineCandidateMessage');if(el){el.textContent='';el.classList.remove('error')}}
function pipelineSyncSelectedRadio(){const checked=document.querySelector('#pipelineCandidateList input[name="pipeline-active-candidate"]:checked:not(:disabled)');if(checked?.dataset.candidateId){pipeline.selected.clear();pipeline.selected.add(checked.dataset.candidateId);pipelineSave()}return checked?.dataset.candidateId||null}

const pipelineKey='talentpilot.pipeline.draft.v2.single-candidate';
function pipelineSave(){try{localStorage.setItem(pipelineKey,JSON.stringify({job:pipeline.job,selected:[...pipeline.selected]}))}catch(_){}}
function pipelineStep(n){
 // The progress indicator is not proof that a job-specific assessment exists.
 pipeline.highestStep=Math.max(pipeline.highestStep||2,n);
 for(let i=2;i<=5;i++) {const element=$('pipeline'+['','Job','Candidates','Screen','Review','Interview'][i]);if(element)element.hidden=i!==n;} $('pipelineThanks').hidden=true;
 document.querySelectorAll('#pipelineProgress [data-step]').forEach(el=>{const i=Number(el.dataset.step);el.classList.toggle('active',i===n);el.classList.toggle('done',i<n);el.disabled=i>(pipeline.highestStep||2);el.setAttribute('aria-current',i===n?'step':'false')});
}
document.querySelectorAll('#pipelineProgress [data-step]').forEach(button=>button.addEventListener('click',async()=>{
 const step=Number(button.dataset.step);
 if(step>(pipeline.highestStep||2))return;
 if(step===2){await pipelineCandidatesRender();pipelineStep(2)}
 else if(step===3){if(pipeline.selected.size!==1){pipelineStep(2);msg('pipelineCandidateMessage','Select a candidate to continue.',true);return}await pipelineCandidatesRender();if(pipeline.selected.size!==1){pipelineStep(2);return}pipelineScreenRender();pipelineStep(3)}
 else if(step===4){await pipelineReviewRender()}
 else if(step===5){const id=[...pipeline.selected][0];const journey=id?await pipelineLatestJourney(id):null;if(journey?.evaluation&&journey.job_id===pipeline.job?.id)await pipelineInterviewRender(id,journey.id);else await pipelineReviewRender()}
}));
const pipelineStatusLabels={hire:'HIRED',shortlist:'SELECTED',reject:'REJECTED',hold:'ON HOLD',approve:'APPROVED FOR INTERVIEW'};
const pipelineStatusClasses={hire:'hired',shortlist:'selected',reject:'rejected',hold:'hold',approve:'approved'};
async function pipelineCandidateStatuses(){
 if(!pipeline.job?.id)return {};
 try{const rows=await api('/hiring/jobs/'+encodeURIComponent(pipeline.job.id)+'/candidate-statuses');return Object.fromEntries(rows.map(r=>[r.candidate_id,r]))}
 catch(err){console.warn('Candidate status lookup failed',err);return {}}
}
function pipelineStatusBadge(decision){
 if(!decision)return null;
 return make('span',pipelineStatusLabels[decision]||decision.toUpperCase(),'pipeline-status-badge pipeline-status-'+(pipelineStatusClasses[decision]||'pending'));
}
async function pipelineCandidatesRender(){
 const renderVersion=++pipelineCandidateRenderVersion;
 const renderJobId=String(pipeline.job?.id||'');
 const root=$('pipelineCandidateList');root.replaceChildren();
 const directory=$('pipelineAvailableDirectory');if(directory)directory.replaceChildren();
 if(!pipeline.job?.id){root.append(make('p','Choose a saved job above first.','muted'));return}
 let assigned=[];try{assigned=await api('/hiring/jobs/'+encodeURIComponent(pipeline.job.id)+'/candidates')}catch(err){root.append(make('p','Unable to load applications: '+err.message,'error'));return}
 const statuses=await pipelineCandidateStatuses();if(renderVersion!==pipelineCandidateRenderVersion||renderJobId!==String(pipeline.job?.id||''))return;const assignedIds=new Set(assigned.map(c=>c.id));
 const blocked=new Set(['hire','shortlist','reject','hold']);
 if(!assigned.length)root.append(make('p','No applications for this job yet. Upload a CV or add an existing candidate below.','muted'));
 let activeAllowed=false;
 for(const c of assigned){
  const record=statuses[c.id]||{};const decision=record.final_decision||(record.approval==='reject'?'reject':record.approval);
  const isBlocked=blocked.has(decision)||decision==='approve';
  const label=make('label',null,'pipeline-candidate'),check=make('input');check.type='radio';check.name='pipeline-active-candidate';check.disabled=isBlocked;check.dataset.candidateId=String(c.id);check.checked=!isBlocked&&[...pipeline.selected].some(id=>String(id)===String(c.id));
  if(check.checked)activeAllowed=true;
  check.onchange=()=>{if(isBlocked)return;pipeline.selected.clear();pipeline.selected.add(String(c.id));pipeline.journeys.clear();pipelineSave();pipelineClearSelectionMessage();document.querySelectorAll('#pipelineCandidateList input[name="pipeline-active-candidate"]').forEach(r=>{if(r!==check)r.checked=false});};
  const info=make('span');info.append(make('strong',c.name||'Candidate'),make('small',c.filename||'CV'));
  const badge=pipelineStatusBadge(decision);if(badge)info.append(badge);
  if(isBlocked)info.append(make('small',decision==='reject'?'Rejected for this job — use Re-evaluate to start another attempt.':'Screening locked for this job.','muted'));
  if(record.final_decision&&record.decision_notes)info.append(make('small','Decision reason: '+record.decision_notes));
  if(decision==='reject'){
   const retry=make('button','↻ New evaluation + new questions','btn secondary-btn');retry.type='button';retry.onclick=async ev=>{ev.preventDefault();ev.stopPropagation();if(!confirm('Start a new evaluation attempt for '+c.name+'? Previous rejection stays in history.'))return;
    try{await api('/hiring/jobs/'+encodeURIComponent(pipeline.job.id)+'/candidates/'+encodeURIComponent(c.id)+'/reevaluation',{method:'POST'});pipeline.selected.clear();pipeline.selected.add(c.id);pipeline.journeys.clear();pipeline.forceReevaluation=c.id;pipelineSave();pipelineScreenRender();pipelineStep(3)}catch(err){msg('pipelineCandidateMessage',err.message,true)}
   };info.append(retry)
  }
  label.append(check,info);root.append(label)
 }
 if(!activeAllowed&&pipeline.selected.size){pipeline.selected.clear();pipelineSave()}
 const nextButton=$('pipelineNext');if(nextButton)nextButton.disabled=!activeAllowed;
 if(directory){
  const available=allCandidates.filter(c=>!assignedIds.has(c.id));
  if(!available.length)directory.append(make('p','All saved candidates are already associated with this job.','muted'));
  for(const c of available){const item=make('div',null,'pipeline-candidate');const info=make('span');info.append(make('strong',c.name||'Candidate'),make('small',c.filename||'CV'));
   const add=make('button','+ Add to this job','btn secondary-btn');add.type='button';add.onclick=async()=>{add.disabled=true;try{await api('/hiring/jobs/'+encodeURIComponent(pipeline.job.id)+'/candidates/'+encodeURIComponent(c.id),{method:'POST'});pipeline.selected.clear();pipeline.selected.add(c.id);pipeline.journeys.clear();pipelineSave();await pipelineCandidatesRender();msg('pipelineCandidateMessage',c.name+' added to this job.')}catch(err){msg('pipelineCandidateMessage',err.message,true)}finally{add.disabled=false}};
   item.append(info,add);directory.append(item)
  }
 }
}

{ const form=$('pipelineJobForm');
  function field(name,element){const label=make('label',name);label.append(element);return label}
  function selectFrom(values){const el=make('select');values.forEach(v=>{const o=make('option',v);o.value=v;el.append(o)});return el}
  const grid=make('div',null,'talent-role-grid');
  const catalog={
    'Backend Engineering':{'Java / Spring Boot':['Java','Spring Boot','REST APIs','SQL','Microservices','Docker'],'Python / FastAPI':['Python','FastAPI','PostgreSQL','REST APIs','Docker'],'Node.js / TypeScript':['Node.js','TypeScript','REST APIs','PostgreSQL']},
    'Frontend Engineering':{'React / Next.js':['JavaScript','TypeScript','React','Next.js','Accessibility'],'Angular':['TypeScript','Angular','RxJS','Testing']},
    'Data & AI':{'Generative AI / LLM':['Python','LLMs','RAG','Vector Databases','Model Evaluation'],'Data Engineering':['Python','SQL','Spark','Airflow','ETL'],'Machine Learning':['Python','PyTorch','Model Evaluation','MLOps']},
    'Cloud & DevOps':{'DevOps / Kubernetes':['Docker','Kubernetes','Terraform','CI/CD','Observability'],'AWS Cloud':['AWS','IAM','Networking','Terraform','Monitoring']},
    'Quality & Security':{'QA Automation':['Selenium','Playwright','API Testing','Test Automation'],'Application Security':['Threat Modeling','OWASP','Secure SDLC']},
    'Other':{'Custom Technology Stack':[]}
  };
  const priorities=['Technical expertise','Production experience','System design','Coding & problem solving','Cloud & deployment','Communication','Leadership','Testing & quality'];
  const domain=selectFrom(Object.keys(catalog)),technology=make('select'),role=$('pipelineRole'),minYears=$('pipelineYears'),maxYears=make('input'),skills=make('div',null,'job-builder-skills'),focus=make('div',null,'job-builder-skills'),extra=make('textarea'),jd=$('pipelineJD');
  role.placeholder='e.g. Senior Backend Engineer';role.required=true;role.minLength=2;role.maxLength=180;
  minYears.type='number';minYears.min='0';minYears.max='40';minYears.required=true;
  maxYears.type='number';maxYears.min='0';maxYears.max='40';maxYears.placeholder='No maximum';
  extra.rows=3;extra.maxLength=3000;extra.placeholder='Optional business/domain requirements';
  jd.rows=9;jd.required=true;jd.minLength=20;jd.maxLength=12000;
  const previewBtn=make('button','✦ Generate job description & AI criteria','btn secondary-btn');previewBtn.type='button';

  const previewInfo=make('div',null,'job-builder-preview');
  const state={config:null};
  function checks(root,items,defaultCount){root.replaceChildren();items.forEach((value,i)=>{const label=make('label',null,'job-builder-check');const box=make('input');box.type='checkbox';box.checked=i<defaultCount;box.value=value;box.addEventListener('change',()=>{state.config=null});label.append(box,make('span',value));root.append(label)})}
  function setTechnology(){technology.replaceChildren();Object.keys(catalog[domain.value]).forEach(v=>{const o=make('option',v);o.value=v;technology.append(o)});setSkills()}
  function setSkills(){checks(skills,catalog[domain.value][technology.value],5);state.config=null}
  domain.onchange=setTechnology;technology.onchange=setSkills;setTechnology();checks(focus,priorities,3);
  grid.append(field('Technology domain',domain),field('Technology stack',technology),field('Maximum experience (optional)',maxYears));
  form.querySelector('#pipelineJD').closest('label').before(grid,make('h4','Required technical skills'),skills,make('h4','Evaluation priorities'),focus,field('Additional requirements',extra),previewBtn,previewInfo,make('h4','Job description (editable)')); 
  function chosen(container){return [...container.querySelectorAll('input:checked')].map(x=>x.value)}
  function config(){const min=Number(minYears.value),max=maxYears.value.trim()===''?null:Number(maxYears.value);if(max!==null&&max<min)throw Error('Maximum experience cannot be less than minimum experience.');const selected=chosen(skills);if(!selected.length)throw Error('Select at least one required skill.');return {domain:domain.value,technology:technology.value,role_title:role.value.trim(),min_experience:min,max_experience:max,required_skills:selected,priorities:chosen(focus),additional_requirements:extra.value.trim()}}
  for(const el of [domain,technology,role,minYears,maxYears,extra])el.addEventListener('change',()=>{state.config=null});
  previewBtn.onclick=async()=>{previewBtn.disabled=true;previewInfo.textContent='Generating evaluation criteria…';try{const result=await api('/job-builder/preview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(config())});jd.value=result.job_description;state.config=result.configuration;previewInfo.replaceChildren(make('strong','Role-specific job description generated. Review and edit below.'));const detail=make('details');detail.append(make('summary','View AI evaluation instructions'),make('pre',result.evaluation_instructions));previewInfo.append(detail)}catch(err){previewInfo.textContent='Unable to generate criteria: '+err.message;previewInfo.classList.add('error')}finally{previewBtn.disabled=false}};
  window.pipelineBuilder={config,restore(saved){if(!saved)return;domain.value=saved.domain||domain.value;setTechnology();technology.value=saved.technology||technology.value;setSkills();for(const box of skills.querySelectorAll('input'))box.checked=(saved.required_skills||[]).includes(box.value);for(const box of focus.querySelectorAll('input'))box.checked=(saved.priorities||[]).includes(box.value);maxYears.value=saved.max_experience??'';extra.value=saved.additional_requirements||'';}};
}
$('pipelineJobForm').onsubmit=async e=>{e.preventDefault();const role=$('pipelineRole').value.trim(),jd=$('pipelineJD').value.trim();if(role.length<2||jd.length<20)return;const btn=e.submitter;btn.disabled=true;try{const saved=await api('/hiring/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:role,description:jd,min_years:Number($('pipelineYears').value),job_config:window.pipelineBuilder.config()})});pipelineResetJobProgress();pipeline.job={id:saved.id,role,jd,years:saved.min_years,config:saved.job_config};pipelineSave();$('pipelineRoleSummary').textContent=role+' · '+pipeline.job.years+'+ years';pipelineLoadJobSuggestions();pipelineCandidatesRender();pipelineStep(2);navigate('pipeline');msg('pipelineJobMessage','Job saved to PostgreSQL. Add candidates next.')}catch(err){msg('pipelineJobMessage',err.message,true)}finally{btn.disabled=false}};
$('pipelineEditJob').onclick=()=>navigate('jobs');$('pipelineCreateJob').onclick=()=>navigate('jobs');
$('pipelineUploadForm').onsubmit=async e=>{e.preventDefault();if(!pipeline.job?.id){msg('pipelineCandidateMessage','Choose a job from the suggestions first.',true);return}const button=e.submitter;button.disabled=true;msg('pipelineCandidateMessage','Uploading and indexing resume…');try{const fd=new FormData();fd.append('name',$('pipelineCandidateName').value.trim());fd.append('file',$('pipelineResume').files[0]);const uploaded=await api('/candidates/upload',{method:'POST',body:fd});const id=uploaded.id||uploaded.candidate_id;pipeline.selected.clear();pipeline.selected.add(id);pipeline.journeys.clear();await api('/hiring/jobs/'+encodeURIComponent(pipeline.job.id)+'/candidates/'+encodeURIComponent(id),{method:'POST'});pipelineSave();await loadCandidates();pipelineCandidatesRender();$('pipelineUploadForm').reset();msg('pipelineCandidateMessage','Resume indexed and added to this job.')}catch(err){msg('pipelineCandidateMessage',err.message,true)}finally{button.disabled=false}};
$('pipelineNext').onclick=async()=>{
 if(!pipeline.job?.id){msg('pipelineCandidateMessage','Choose a job first.',true);return}
 const id=pipelineSyncSelectedRadio();
 if(!id){msg('pipelineCandidateMessage','Select one eligible candidate before screening.',true);return}
 const btn=$('pipelineNext');btn.disabled=true;
 try{
  const statuses=await pipelineCandidateStatuses();
  const record=statuses[id]||{};
  const decision=record.final_decision||(record.approval==='reject'?'reject':record.approval);
  if(['hire','shortlist','reject','hold','approve'].includes(decision)){
   msg('pipelineCandidateMessage','This candidate already has a job-specific decision. Use the appropriate next action instead of repeating screening.',true);
   await pipelineCandidatesRender();return;
  }
  pipeline.selected.clear();pipeline.selected.add(id);pipelineSave();pipelineClearSelectionMessage();pipelineScreenRender();pipelineStep(3);
 }catch(err){msg('pipelineCandidateMessage','Unable to confirm screening eligibility: '+err.message,true)}
 finally{btn.disabled=false}
};
function pipelineScreenRender(){const root=$('pipelineScreenList');root.replaceChildren();for(const id of pipeline.selected){const c=allCandidates.find(x=>String(x.id)===String(id));const item=make('div',null,'pipeline-candidate');item.append(make('strong',c?.name||id),make('span','Ready for role-specific evaluation','muted'));root.append(item)}}
// Keep progress visible while the synchronous AI workflow is running. The request
// can take time because several LLM calls and retrieval steps are performed.
function evaluationProgress(container,label){
 const wrap=make('div',null,'evaluation-progress');wrap.setAttribute('role','status');wrap.setAttribute('aria-live','polite');
 const spinner=make('span',null,'evaluation-spinner');spinner.setAttribute('aria-hidden','true');
 const message=make('span',label||'AI evaluation in progress…');wrap.append(spinner,message);container.append(wrap);
 return {wrap,message,done(text,failed=false){spinner.remove();wrap.classList.toggle('evaluation-failed',failed);message.textContent=text}};
}
async function pipelineLatestJourney(id){
 const journeys=await api('/journeys/candidate/'+encodeURIComponent(id));
 return journeys.filter(j=>String(j.job_id)===String(pipeline.job?.id)&&String(j.candidate_id)===String(id)).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)||String(b.id).localeCompare(String(a.id)))[0]||null;
}
$('pipelineRun').onclick=async()=>{
 const btn=$('pipelineRun');if(btn.disabled)return;btn.disabled=true;
 const out=$('pipelineResults');out.replaceChildren();let success=0;
 const selectedIds=[...pipeline.selected];
 for(const id of selectedIds){
  const c=allCandidates.find(x=>x.id===id),panel=make('article',null,'pipeline-result');
  panel.append(make('h3',c?.name||'Candidate'));out.append(panel);
  const progress=evaluationProgress(panel,'Step 1/3 · Analyzing résumé…');
  try{
   await api('/hiring/jobs/'+encodeURIComponent(pipeline.job.id)+'/candidates/'+encodeURIComponent(id),{method:'POST'});
   const analysis=await api('/resume-intelligence/candidates/'+encodeURIComponent(id)+'/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({job_description:pipeline.job.jd,target_role:pipeline.job.role,ai_suggestions:false})});
   progress.message.textContent='Step 2/3 · Evaluating job evidence and generating interview questions…';
   renderDetailedResumeReport(analysis,panel);
   const retry=pipeline.forceReevaluation===id;
   const existing=retry?null:await pipelineLatestJourney(id);
   if(existing?.status==='failed') {
    progress.done('Previous evaluation failed: '+(existing.error||'See server logs for details.'),true);
    const retryButton=make('button','↻ Retry failed evaluation','btn secondary-btn');retryButton.type='button';
    retryButton.onclick=()=>{pipeline.forceReevaluation=id;btn.disabled=false;btn.click()};
    panel.append(retryButton);continue;
   }
   const journey=existing||await api('/journeys/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidate_id:id,job_id:pipeline.job.id,role_title:pipeline.job.role,job_description:pipeline.job.jd,job_config:pipeline.job.config})});
   pipeline.journeys.set(id,journey);if(retry)pipeline.forceReevaluation=null;
   const verified=await pipelineLatestJourney(id);
   if(!verified?.evaluation){
    const detail=verified?.checkpoint_error||verified?.error||'The evaluation checkpoint has not returned an assessment.';
    progress.done('Evaluation not ready: '+detail,true);
    const refresh=make('button','↻ Check evaluation status','btn secondary-btn');refresh.type='button';refresh.onclick=async()=>{refresh.disabled=true;try{const latest=await pipelineLatestJourney(id);if(latest?.evaluation){progress.done('✓ Evaluation ready for approval');refresh.remove();const action=profileAction('Review candidate & interview questions',async()=>{pipelineStep(4);await pipelineReviewRender()},'primary-btn');panel.append(action);$('pipelineReviewNext').hidden=false;}else progress.done('Still unavailable: '+(latest?.checkpoint_error||latest?.error||latest?.status||'processing'),true)}catch(e){progress.done('Status check failed: '+e.message,true)}finally{refresh.disabled=false}};panel.append(refresh);
    if(verified?.status==='failed'){const retryButton=make('button','↻ Retry failed evaluation','btn secondary-btn');retryButton.type='button';retryButton.onclick=()=>{pipeline.forceReevaluation=id;btn.disabled=false;btn.click()};panel.append(retryButton)}
    continue;
   }
   progress.done('✓ Step 3/3 · Evaluation saved and ready for approval');success++;
   const action=profileAction('Review candidate & interview questions',async()=>{pipelineStep(4);await pipelineReviewRender()},'primary-btn');panel.append(action);
  }catch(err){
   progress.done('Evaluation failed: '+err.message,true);
   const retryButton=make('button','↻ Retry evaluation','btn secondary-btn');retryButton.type='button';
   retryButton.onclick=()=>{pipeline.forceReevaluation=id;btn.disabled=false;btn.click()};
   panel.append(retryButton);
  }
 }
 btn.disabled=false;$('pipelineReviewNext').hidden=success===0;
 msg('pipelineScreenMessage',success+' of '+selectedIds.length+' evaluations verified as ready for approval.');
 await loadCandidates();
};
function pipelineSkillChips(parent,values,empty){
 const wrap=make('div',null,'review-chip-row');
 if(!values?.length)wrap.append(make('span',empty,'muted'));
 else values.forEach(v=>wrap.append(make('span',v,'review-chip')));
 parent.append(wrap);
}
function pipelineEvaluationCard(parent,j){
 const ev=j.evaluation;
 if(!ev){parent.append(make('p','The AI evaluation is not available yet. Refresh the status; do not restart screening.','muted'));return}
 const report=make('div',null,'review-evidence');
 report.append(make('h4','AI assessment'),make('p',ev.summary||'No assessment summary returned.'));
 report.append(make('h4','Skills supported by resume evidence'));
 pipelineSkillChips(report,ev.supported_skills,'No job-specific skills supported by the retrieved resume passages.');
 report.append(make('h4','Missing or unclear evidence'));
 pipelineSkillChips(report,ev.missing_or_unclear_skills,'No missing skills identified in the retrieved passages.');
 parent.append(report);
}
async function pipelineReviewRender(){
 const root=$('pipelineReviewList');root.replaceChildren();
 if(!pipeline.job?.id||pipeline.selected.size!==1){pipelineStep(2);root.append(make('p','Select a job and one candidate first.','muted'));return;}
 pipelineStep(4);
 for(const id of pipeline.selected){
  const c=allCandidates.find(x=>x.id===id),card=make('article',null,'pipeline-review-card');card.append(make('h3',c?.name||'Candidate'));root.append(card);
  try{
   const journeys=await api('/journeys/candidate/'+encodeURIComponent(id));
   const jobJourneys=journeys.filter(x=>String(x.job_id)===String(pipeline.job.id)&&String(x.candidate_id)===String(id));
   const j=jobJourneys.sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)||String(b.id).localeCompare(String(a.id)))[0];
   if(!j){
    card.append(make('p','No evaluation exists for this candidate under the selected job. An evaluation from another job cannot be reused.','muted'));
    const go=make('button','← Start evaluation for this job','btn primary-btn');go.type='button';go.onclick=()=>{pipelineScreenRender();pipelineStep(3)};card.append(go);
    continue;
   }
   pipeline.journeys.set(id,j);
   const attemptNumber=jobJourneys.length;card.append(make('p','Evaluation attempt '+attemptNumber+' · Status: '+j.status.replaceAll('_',' '),'muted'));const savedDecisions=await api('/hiring/journeys/'+encodeURIComponent(j.id)+'/decisions');if(savedDecisions.length){const latest=savedDecisions[savedDecisions.length-1];card.append(pipelineStatusBadge(latest.decision),make('p','Decision reason: '+latest.notes,'muted'));}
   if(j.job_id!==pipeline.job.id){card.append(make('p','Evaluation belongs to another job and cannot be used here.','error'));continue;}
   pipelineEvaluationCard(card,j);
   if(!j.evaluation){
    card.append(make('p',j.evaluation_state==='checkpoint_unavailable'?'Saved evaluation checkpoint cannot be read. Check backend logs and database connectivity.':j.status==='failed'?'AI evaluation failed. Check the error below.':'AI evaluation is still processing. Approval will be available when the assessment is saved.','error'));
    if(j.checkpoint_error)card.append(make('p','Checkpoint error: '+j.checkpoint_error,'error'));
    if(j.error)card.append(make('p','Backend error: '+j.error,'error'));
    const refresh=make('button','↻ Check evaluation status','btn secondary-btn');refresh.type='button';refresh.onclick=()=>pipelineReviewRender();card.append(refresh);
    const go=make('button',j.status==='failed'?'← Retry evaluation for this job':'← Return to screening','btn secondary-btn');go.type='button';go.onclick=()=>{if(j.status==='failed')pipeline.forceReevaluation=id;pipelineScreenRender();pipelineStep(3)};card.append(go);
   }
   // Questions and approval are independent API calls: one failure must not hide the other.
   try{
    const questionData=await api('/hiring/journeys/'+encodeURIComponent(j.id)+'/questions');
    const questionList=questionData.questions||[];
    const preview=make('details',null,'journey-details');preview.open=true;
    preview.append(make('summary','Interview questions ('+questionList.length+')'));
    questionList.forEach((q,i)=>preview.append(make('p',(i+1)+'. '+(typeof q==='string'?q:q.question||q.text||String(q)),'profile-question')));
    if(!questionList.length)preview.append(make('p','No questions available yet.','muted'));
    card.append(preview);
   }catch(questionError){card.append(make('p','Questions unavailable: '+questionError.message,'error'))}
   const approval=await api('/hiring/journeys/'+encodeURIComponent(j.id)+'/approval');
   if(!approval.decision){
    card.append(make('h4','Evaluation Decision'));
    if(!j.evaluation)card.append(make('p',j.evaluation_state==='processing'?'⏳ Evaluation in progress — approval is locked until the assessment is saved.':'Evaluation not ready — approval is locked. Use Check evaluation status above.','muted'));
    for(const [value,label] of [['approve','Approve for interview'],['reject','Reject candidate']]){
     const btn=make('button',label,'btn '+(value==='approve'?'primary-btn':'danger-btn'));btn.type='button';btn.disabled=!j.evaluation;
     btn.onclick=async()=>{if(!confirm(label+'?'))return;btn.disabled=true;try{await api('/hiring/journeys/'+encodeURIComponent(j.id)+'/approval',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:value})});await pipelineReviewRender()}catch(e){alert(e.message)}finally{btn.disabled=false}};card.append(btn)
    }
   }else{
    if(!savedDecisions.length)card.append(make('p',approval.decision==='approve'?'Approved for interview':'Rejected at review stage','muted'));
    const open=make('button',approval.decision==='approve'?'Open questions & record answers →':'Record rejection decision →','btn primary-btn');open.onclick=()=>pipelineInterviewRender(id,j.id);card.append(open);
   }
  }catch(err){card.append(make('p','API request failed: '+err.message,'error'))}
 }
}
$('pipelineReviewNext').onclick=async()=>{pipelineStep(4);await pipelineReviewRender()};
$('pipelineGoCandidates').onclick=()=>{pipelineCandidatesRender();pipelineStep(2)};
$('pipelineGoReview').onclick=async()=>{pipelineStep(4);await pipelineReviewRender()};
function interviewField(name,element){const label=make('label',name);label.append(element);return label}
async function pipelineInterviewRender(candidateId,journeyId){
 pipelineStep(5);const root=$('pipelineInterviewContent');root.replaceChildren();
 const c=allCandidates.find(x=>x.id===candidateId);root.append(make('h3',c?.name||'Candidate'));
 try{
  const approval=await api('/hiring/journeys/'+encodeURIComponent(journeyId)+'/approval');
  if(!approval.decision){root.append(make('p','Evaluation decision is required before interview.','error'));return}
  const questionsData=approval.decision==='approve'?await api('/hiring/journeys/'+encodeURIComponent(journeyId)+'/questions'):{questions:[],source:'not_applicable'};
  const questions=(questionsData.questions||[]).map(q=>typeof q==='string'?q:(q.question||q.text||JSON.stringify(q)));
  root.append(make('p',approval.decision==='approve'?'Interview questions · '+questions.length+' · '+(questionsData.source==='ai'?'AI-generated':'Based on saved evaluation, no extra AI call'):'Candidate rejected during approval; interview not applicable.','muted'));
  root.append(make('h4','Mark each interview question as Answered or Unanswered'));
  const list=make('div',null,'interview-question-list');root.append(list);
  const decisionSection=make('div',null,'interview-decision-section');root.append(decisionSection);
  async function loadAnswers(){return await api('/hiring/journeys/'+encodeURIComponent(journeyId)+'/answers')}
  async function renderQuestions(){
   list.replaceChildren();if(approval.decision!=='approve')return;
   let answers=[];let answerLoadError=null;try{answers=await loadAnswers()}catch(err){answerLoadError=err.message}
   const byQuestion=new Map(answers.map(a=>[a.question,a]));
   const completed=questions.filter(q=>byQuestion.has(q)).length;
   list.append(make('h4','Question outcomes · '+completed+' / '+questions.length+' recorded'));
   if(answerLoadError)list.append(make('p','Saved answer history unavailable: '+answerLoadError+'. You can still view the questions and attempt to save responses.','error'));
   if(!questions.length){list.append(make('p','No interview questions were returned. Please check evaluation status.','error'));return}
   questions.forEach((q,i)=>{
    const existing=byQuestion.get(q),card=make('article',null,'pipeline-review-card');
    card.append(make('h4','Question '+(i+1)),make('p',q,'profile-question'));
    const outcome=make('select');for(const [value,label] of [['answered','Answered'],['unanswered','Unanswered / skipped']]){const o=make('option',label);o.value=value;outcome.append(o)}
    outcome.value=existing?.status||'answered';
    const answer=make('textarea');answer.placeholder='Candidate answer';answer.value=existing?.answer||'';
    const notes=make('textarea');notes.placeholder='Reviewer notes / reason unanswered';notes.value=existing?.reviewer_notes||'';
    const rating=make('select');for(const value of ['','1','2','3','4','5']){const o=make('option',value||'Not rated');o.value=value;rating.append(o)}rating.value=existing?.rating?String(existing.rating):'';
    const update=()=>{const skipped=outcome.value==='unanswered';answer.disabled=skipped;rating.disabled=skipped;answer.required=!skipped;notes.required=skipped};outcome.onchange=update;update();
    const form=make('form');const save=make('button',existing?'Update question outcome':'Save question outcome','btn primary-btn');save.type='submit';
    const feedback=make('div',null,'message');
    form.append(interviewField('Status',outcome),interviewField('Candidate answer',answer),interviewField('Reviewer notes / unanswered reason',notes),interviewField('Human rating (1–5)',rating),save,feedback);
    form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await api('/hiring/journeys/'+encodeURIComponent(journeyId)+'/answers',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q,status:outcome.value,answer:outcome.value==='unanswered'?'':answer.value,reviewer_notes:notes.value,rating:outcome.value==='unanswered'?null:(rating.value?Number(rating.value):null)})});await renderQuestions();try{await renderDecisions()}catch(decisionError){msg('pipelineInterviewMessage','Answer saved. Decision panel error: '+decisionError.message,true)}msg('pipelineInterviewMessage','Interview outcome saved.')}catch(err){feedback.textContent='Could not save: '+err.message;feedback.classList.add('error')}finally{save.disabled=false}};
    card.append(make('p',existing?'Saved: '+existing.status.toUpperCase():'Not recorded yet','muted'),form);list.append(card);
   });
  }
  async function renderDecisions(){
   decisionSection.replaceChildren();decisionSection.append(make('h4','Final hiring decision'));
   const decisions=await api('/hiring/journeys/'+encodeURIComponent(journeyId)+'/decisions');
   if(decisions.length){
    const d=decisions[decisions.length-1];
    decisionSection.append(pipelineStatusBadge(d.decision),make('p','Decision reason: '+d.notes,'profile-question'));
    const revise=make('button','✎ Update saved decision','btn secondary-btn');revise.type='button';
    const editor=make('form');editor.hidden=true;
    const selection=make('select');
    for(const v of (approval.decision==='reject'?['reject','hold']:['shortlist','hold','reject','hire'])){
      const option=make('option',v.toUpperCase());option.value=v;selection.append(option)
    }
    selection.value=d.decision;
    const rationale=make('textarea');rationale.value=d.notes;rationale.required=true;rationale.minLength=3;
    const save=make('button','Save updated decision','btn primary-btn');save.type='submit';
    const info=make('p','Previous decision and reason will remain in the audit history.','muted');
    editor.append(interviewField('Revised decision',selection),interviewField('Reason for change',rationale),info,save);
    revise.onclick=()=>{editor.hidden=!editor.hidden};
    editor.onsubmit=async e=>{e.preventDefault();if(!confirm('Update the saved decision? The change will be recorded in history.'))return;
      save.disabled=true;
      try{await api('/hiring/journeys/'+encodeURIComponent(journeyId)+'/decisions/'+encodeURIComponent(d.id),{
        method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:selection.value,notes:rationale.value})});
        await loadCandidates();pipelineShowThanks(c?.name||'Candidate',selection.value)
      }catch(err){info.textContent='Update failed: '+err.message;info.classList.add('error');save.disabled=false}
    };
    decisionSection.append(revise,editor);
    try{const history=await api('/hiring/journeys/'+encodeURIComponent(journeyId)+'/decision-history');
      if(history.length){const details=make('details');details.append(make('summary','Decision update history ('+history.length+')'));
        history.forEach(h=>details.append(make('p',h.previous_decision.toUpperCase()+' → '+h.new_decision.toUpperCase()+' · '+new Date(h.changed_at).toLocaleString()+' · '+h.new_notes,'muted')));
        decisionSection.append(details)}
    }catch(err){console.warn('Decision audit history unavailable',err)}
    return
   }
   const answers=approval.decision==='approve'?await loadAnswers():[];
   const done=new Set(answers.map(a=>a.question));const allMarked=questions.length>0&&questions.every(q=>done.has(q));const anyAnswered=answers.some(a=>a.status==='answered');
   const form=make('form');const decision=make('select');for(const v of (approval.decision==='reject'?['reject','hold']:['shortlist','hold','reject','hire'])){const o=make('option',v);o.value=v;decision.append(o)}
   const rationale=make('textarea');rationale.required=true;rationale.placeholder='Reason for decision';const save=make('button','Save final decision','btn primary-btn');save.type='submit';const info=make('p','','muted');
   function validate(){const blocked=['shortlist','hire'].includes(decision.value)&&(!allMarked||!anyAnswered);save.disabled=blocked;info.textContent=blocked?'For selection/hiring, mark every question and record at least one answered response. Rejection and hold remain available.':''}
   decision.onchange=validate;validate();form.append(interviewField('Decision',decision),interviewField('Decision rationale',rationale),info,save);
   form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{await api('/hiring/journeys/'+encodeURIComponent(journeyId)+'/decisions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:decision.value,notes:rationale.value})});await loadCandidates();pipelineShowThanks(c?.name||'Candidate',decision.value)}catch(err){msg('pipelineInterviewMessage',err.message,true);save.disabled=false}};
   decisionSection.append(form);
  }
  await renderQuestions();try{await renderDecisions()}catch(err){decisionSection.append(make('p','Final decision unavailable: '+err.message,'error'))}
 }catch(err){root.append(make('p','Unable to load interview: '+err.message,'error'))}
}
function pipelineShowThanks(name,decision){
 for(const id of ['pipelineJob','pipelineCandidates','pipelineScreen','pipelineReview','pipelineInterview'])$(id).hidden=true;
 $('pipelineThanks').hidden=false;
 const word={shortlist:'selected',hire:'hired',reject:'rejected',hold:'placed on hold'}[decision]||'reviewed';
 $('pipelineThanksTitle').textContent='Evaluation submitted successfully for '+name+'!';
 $('pipelineThanksMessage').textContent='Thank you for completing the evaluation. '+name+' has been '+word+' for this position. Your decision and interview notes are securely saved. You can review the outcome in Candidates at any time.';
 $('pipelineThanksBadge').replaceChildren(pipelineStatusBadge(decision));window.scrollTo({top:0,behavior:'smooth'});
}
$('pipelineThanksCandidates').onclick=async()=>{await loadCandidates();navigate('candidates')};
$('pipelineThanksSelected').onclick=async()=>{await loadCandidates();navigate('selected')};
$('pipelineThanksNext').onclick=async()=>{pipeline.selected.clear();pipeline.journeys.clear();pipelineSave();await pipelineCandidatesRender();pipelineStep(2);navigate('pipeline')};
$('pipelineBackReview').onclick=async()=>{pipelineStep(4);await pipelineReviewRender()};
$('pipelineNewJob').onclick=()=>navigate('jobs');
try{const saved=JSON.parse(localStorage.getItem(pipelineKey)||'null');if(saved?.job?.id){pipeline.job=saved.job;pipeline.selected=new Set((saved.selected||[]).slice(-1));window.pipelineBuilder.restore(saved.job.config);$('pipelineRole').value=saved.job.role;$('pipelineJD').value=saved.job.jd;$('pipelineYears').value=saved.job.years;$('pipelineRoleSummary').textContent=saved.job.role+' · '+saved.job.years+'+ years';pipelineStep(2)}}catch(_){ }

// Persisted jobs are available even when this browser's draft has been cleared.
async function pipelineLoadJobSuggestions(){
 const root=$('pipelineJobSuggestions');root.replaceChildren();
 try{const allJobs=await api('/hiring/jobs');if(pipeline.job?.id){const current=allJobs.find(j=>j.id===pipeline.job.id);if(!current||current.status!=='active'){pipeline.job=null;pipeline.selected.clear();pipeline.journeys.clear();pipelineSave()}}const jobs=allJobs.filter(j=>j.status!=='archived');if(!jobs.length){root.append(make('p','No jobs yet. Open Define Job to create your first role.','muted'));return}
 for(const job of jobs){const active=pipeline.job?.id===job.id;const card=make('button',null,'job-suggestion '+(active?'job-suggestion-active':''));card.type='button';
 const expired=job.status==='expired';const title=make('strong',job.title),detail=make('span',(job.min_years||0)+'+ years · '+((job.job_config||{}).technology||'Technology role')+(expired?' · EXPIRED':'')+(job.expires_at?' · Closes '+new Date(job.expires_at).toLocaleString():''),'muted');card.disabled=expired;
 card.append(make('span',expired?'EXPIRED':active?'✓ ACTIVE JOB':'SELECT JOB','job-choice-label'),title,detail);card.onclick=async()=>{
 pipelineResetJobProgress();pipeline.job={id:job.id,role:job.title,jd:job.description,years:job.min_years,config:job.job_config};pipelineSave();
 $('pipelineRole').value=job.title;$('pipelineJD').value=job.description;$('pipelineYears').value=job.min_years;window.pipelineBuilder.restore(job.job_config);
 $('pipelineRoleSummary').textContent=job.title+' · '+job.min_years+'+ years';await pipelineLoadJobSuggestions();await pipelineCandidatesRender();pipelineStep(2);navigate('pipeline');};root.append(card)}
 }catch(err){root.append(make('p','Could not load saved jobs: '+err.message,'error'))}
}
pipelineLoadJobSuggestions();
pipelineStep(2);

// Admin job controls: all changes require the existing admin API key.
async function loadAdminJobManagement(){
 const root=$('adminJobsList');root.replaceChildren(make('p','Loading saved jobs…','muted'));
 try{const jobs=await api('/hiring/jobs');root.replaceChildren();if(!jobs.length){root.append(make('p','No saved jobs.','muted'));return}
  for(const job of jobs){const card=make('div',null,'job-admin-row');const info=make('div');info.append(make('strong',job.title+' · '+job.status.toUpperCase()),make('small','Job ID: '+job.id));
   const date=make('input');date.type='datetime-local';date.setAttribute('aria-label','Expiry for '+job.title);if(job.expires_at){const d=new Date(job.expires_at);date.value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
   const save=make('button','Save expiry','btn secondary-btn');save.type='button';save.onclick=async()=>{try{await api('/hiring/admin/jobs/'+job.id+'/expiry',{method:'PUT',headers:{...adminHeaders(),'Content-Type':'application/json'},body:JSON.stringify({expires_at:date.value?new Date(date.value).toISOString():null})});adminResult('Expiry saved for job '+job.id);await loadAdminJobManagement();await pipelineLoadJobSuggestions()}catch(e){adminResult(e.message,true)}};
   const archive=make('button',job.status==='archived'?'Restore job':'Remove from active list','btn secondary-btn');archive.type='button';archive.onclick=async()=>{if(!confirm((job.status==='archived'?'Restore':'Archive')+' job '+job.title+' ('+job.id+')? Candidate history will be retained.'))return;try{await api('/hiring/admin/jobs/'+job.id+'/'+(job.status==='archived'?'restore':'archive'),{method:'POST',headers:adminHeaders()});adminResult('Job updated.');if(pipeline.job?.id===job.id&&job.status!=='archived'){pipeline.job=null;pipeline.selected.clear();pipelineSave()}await loadAdminJobManagement();await pipelineLoadJobSuggestions()}catch(e){adminResult(e.message,true)}};
   card.append(info,date,save,archive);root.append(card)
  }
 }catch(e){root.replaceChildren(make('p','Could not load jobs: '+e.message,'error'))}
}
$('loadAdminJobs').addEventListener('click',loadAdminJobManagement);
const initialPage=routeFromUrl();
history.replaceState({page:initialPage},'',canonicalPath(initialPage));
navigate(initialPage,{updateUrl:false});
