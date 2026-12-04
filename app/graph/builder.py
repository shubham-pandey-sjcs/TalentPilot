from langgraph.graph import StateGraph, START, END
from langgraph.types import interrupt
from app.graph.state import RecruitmentState
from app.agents.nodes import job_analyst, evidence_retriever, candidate_evaluator, interview_planner, outreach_agent

def approval_gate(state: RecruitmentState) -> dict:
    decision = interrupt({
        "type":"outreach_approval",
        "message":"Review evidence and interview plan before simulated outreach",
        "candidates":state["candidates"],
        "evaluations":state["evaluations"],
        "interview_plans":state["interview_plans"]
    })
    return {"approval":decision,"stage":"approval_recorded"}

def build_graph(checkpointer):
    graph = StateGraph(RecruitmentState)
    for name,fn in [("job_analyst",job_analyst),("evidence_retriever",evidence_retriever),
                    ("candidate_evaluator",candidate_evaluator),("interview_planner",interview_planner),
                    ("approval_gate",approval_gate),("outreach_agent",outreach_agent)]:
        graph.add_node(name,fn)
    graph.add_edge(START,"job_analyst")
    graph.add_edge("job_analyst","evidence_retriever")
    graph.add_edge("evidence_retriever","candidate_evaluator")
    graph.add_edge("candidate_evaluator","interview_planner")
    graph.add_edge("interview_planner","approval_gate")
    graph.add_edge("approval_gate","outreach_agent")
    graph.add_edge("outreach_agent",END)
    return graph.compile(checkpointer=checkpointer)
