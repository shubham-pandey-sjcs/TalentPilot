from app.agents.nodes import outreach_agent
from app.main import normalize_candidate_name

def test_rejected_outreach():
    result = outreach_agent({"approval":{"decision":"reject"}})
    assert result["outreach_results"]["status"] == "not_sent"

def test_approved_outreach_is_simulated():
    result = outreach_agent({"approval":{"decision":"approve","candidate":"id-1"},
       "candidates":[{"id":"id-1","name":"Candidate A"}]})
    assert result["outreach_results"]["status"] == "simulated"

def test_candidate_name_is_normalized():
    assert normalize_candidate_name("  Ada   Lovelace  ") == "Ada Lovelace"

def test_candidate_name_placeholder_is_rejected():
    import pytest
    from fastapi import HTTPException

    for candidate_name in (" Candidate Name ", "   "):
        with pytest.raises(HTTPException) as exc_info:
            normalize_candidate_name(candidate_name)
        assert exc_info.value.status_code == 422
