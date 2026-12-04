"""Regression coverage for the detailed ATS and keyword report."""
from app import resume_intelligence as ri


def test_role_specific_report(monkeypatch):
    monkeypatch.setattr(ri, 'get_candidate_detail', lambda _id: {
        'name': 'Example Candidate',
        'chunks': [{'content': 'Experience\nSkills\nEducation\nProjects\nJava Spring Boot. Improved latency 15% in 4 services.\n- Built APIs\n- Fixed issues\n- Optimized SQL'}]
    })
    report = ri.review_resume('example', ri.ResumeReview(job_description='Java, Spring Boot, Kubernetes'))
    assert report['coverage']['required'] == 3
    assert report['coverage']['matched'] == 2
    assert 'kubernetes' in report['missing_keywords']
    assert report['job_match_score'] == 67
    assert report['strengths']
    assert 0 <= report['estimated_score'] <= 100


def test_no_jd_is_not_fabricated_as_match(monkeypatch):
    monkeypatch.setattr(ri, 'get_candidate_detail', lambda _id: {
        'name': 'Example Candidate', 'chunks': [{'content': 'Experience and Skills: Python'}]
    })
    report = ri.review_resume('example', ri.ResumeReview())
    assert report['job_match_score'] is None
    assert report['coverage']['required'] == 0
