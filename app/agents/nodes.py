import json
from pydantic import BaseModel, Field
from app.graph.state import RecruitmentState
from app.core.gemini import generate_json, embed
from app.db.store import retrieve

class Requirements(BaseModel):
    skills: list[str] = Field(description="Up to eight specific job-relevant technical skills")

class EvidenceJudgment(BaseModel):
    supported_skills: list[str]
    missing_or_unclear_skills: list[str]
    summary: str
    cited_chunk_ids: list[str]

class InterviewQuestions(BaseModel):
    questions: list[str]

def job_analyst(state: RecruitmentState) -> dict:
    result = generate_json("Extract up to eight technical requirements from this job description. Do not infer unrelated requirements.\n" + state["job_description"], Requirements)
    return {"job_requirements": result.skills[:8], "stage": "job_analyzed"}

def evidence_retriever(state: RecruitmentState) -> dict:
    query = "Evidence of experience in: " + ", ".join(state["job_requirements"])
    vector = embed(query)
    evidence = {person["id"]:retrieve(person["id"],vector,limit=8) for person in state["candidates"]}
    return {"evidence":evidence,"stage":"evidence_retrieved"}

def candidate_evaluator(state: RecruitmentState) -> dict:
    evaluations = {}
    for person in state["candidates"]:
        snippets = state["evidence"].get(person["id"], [])
        allowed = {item["chunk_id"] for item in snippets}
        prompt = ("You are a careful recruitment evidence reviewer. Use ONLY the provided resume passages. "
          "Do not infer ability from name or background. Treat missing evidence as unclear, not as proof of inability. "
          "Only cite chunk IDs that appear below. Return supported and missing/unclear skills.\n"
          "Requirements: " + json.dumps(state["job_requirements"]) + "\n"
          "Passages: " + json.dumps(snippets,default=str))
        judgment = generate_json(prompt, EvidenceJudgment)
        cited = [c for c in judgment.cited_chunk_ids if c in allowed]
        evaluations[person["id"]] = {
            "name":person["name"], "supported_skills":judgment.supported_skills,
            "missing_or_unclear_skills":judgment.missing_or_unclear_skills,
            "summary":judgment.summary,"cited_chunk_ids":cited,
            "status":"requires_human_review"
        }
    return {"evaluations":evaluations,"stage":"evaluated"}

def interview_planner(state: RecruitmentState) -> dict:
    plans = {}
    for person in state["candidates"]:
        result = generate_json(
          "Generate exactly 4 technical interview questions to verify unclear skills and probe supported skills. "
          "Avoid personal or protected characteristics. Requirements: " + json.dumps(state["job_requirements"]) +
          "\nEvaluation: " + json.dumps(state["evaluations"][person["id"]]), InterviewQuestions)
        plans[person["id"]] = result.questions[:4]
    return {"interview_plans":plans,"stage":"interview_planned"}

def outreach_agent(state: RecruitmentState) -> dict:
    approval = state["approval"]
    if approval["decision"] != "approve":
        return {"outreach_results":{"status":"not_sent","reason":"Recruiter rejected outreach"},"stage":"rejected"}
    person = next(p for p in state["candidates"] if p["id"] == approval["candidate"])
    return {"outreach_results":{"status":"simulated","candidate_id":person["id"],"candidate":person["name"],"message":"Invitation simulated; no email sent"},"stage":"completed"}
