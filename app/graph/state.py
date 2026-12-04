from typing import Any, TypedDict

class RecruitmentState(TypedDict, total=False):
    job_description: str
    candidate_ids: list[str]
    candidate_names: list[str]
    candidates: list[dict[str,str]]
    job_requirements: list[str]
    evidence: dict[str, list[dict[str,Any]]]
    evaluations: dict[str, dict[str,Any]]
    interview_plans: dict[str, list[str]]
    approval: dict[str,Any]
    outreach_results: dict[str,Any]
    stage: str
