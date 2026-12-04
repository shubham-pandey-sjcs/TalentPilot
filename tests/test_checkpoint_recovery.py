import os
from uuid import uuid4

import psycopg
import pytest
from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.types import Command

import app.graph.builder as builder


DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://talentpilot:talentpilot_dev@localhost:5433/talentpilot",
)


def test_workflow_checkpoint_recovers_after_saver_reopens(monkeypatch):
    try:
        with psycopg.connect(DATABASE_URL, connect_timeout=2):
            pass
    except psycopg.OperationalError as exc:
        pytest.skip(f"PostgreSQL checkpoint integration requires a database: {exc}")

    monkeypatch.setattr(
        builder,
        "job_analyst",
        lambda state: {"job_requirements": ["Python"], "stage": "job_analyzed"},
    )
    monkeypatch.setattr(
        builder,
        "evidence_retriever",
        lambda state: {"evidence": {}, "stage": "evidence_retrieved"},
    )
    monkeypatch.setattr(
        builder,
        "candidate_evaluator",
        lambda state: {
            "evaluations": {"candidate-1": {"summary": "Reviewed"}},
            "stage": "evaluated",
        },
    )
    monkeypatch.setattr(
        builder,
        "interview_planner",
        lambda state: {
            "interview_plans": {"candidate-1": []},
            "stage": "interview_planned",
        },
    )

    workflow_id = str(uuid4())
    config = {"configurable": {"thread_id": workflow_id}}
    initial_state = {
        "job_description": "Python engineer with production experience",
        "candidate_ids": ["candidate-1"],
        "candidate_names": ["Candidate One"],
        "candidates": [{"id": "candidate-1", "name": "Candidate One"}],
        "stage": "started",
    }

    try:
        with PostgresSaver.from_conn_string(DATABASE_URL) as saver:
            saver.setup()
            graph = builder.build_graph(saver)
            graph.invoke(initial_state, config=config)
            interrupted = graph.get_state(config)
            assert interrupted.interrupts
            assert interrupted.values["stage"] == "interview_planned"

        with PostgresSaver.from_conn_string(DATABASE_URL) as saver:
            saver.setup()
            graph = builder.build_graph(saver)
            recovered = graph.get_state(config)
            assert recovered.interrupts
            assert recovered.values["stage"] == "interview_planned"
            assert recovered.values["candidate_ids"] == ["candidate-1"]

            graph.invoke(
                Command(
                    resume={"decision": "approve", "candidate": "candidate-1"}
                ),
                config=config,
            )
            completed = graph.get_state(config)
            assert completed.values["stage"] == "completed"
            assert completed.values["outreach_results"]["status"] == "simulated"
    finally:
        with PostgresSaver.from_conn_string(DATABASE_URL) as saver:
            saver.setup()
            saver.delete_thread(workflow_id)
