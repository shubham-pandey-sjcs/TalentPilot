# TalentPilot AI — Guided Hiring Workspace

Main page: http://localhost:8000/dashboard/#pipeline

## Guided flow
1. Create a job (saved to PostgreSQL).
2. Upload or select candidate CVs for that job.
3. Evaluate, view ATS readiness and JD match.
4. Review evidence and approve/reject simulated outreach.
5. Record interview answers, human ratings and final decisions.

The candidate directory and advanced tools are retained under Advanced tools.

## Install
Back up your existing project and database. Extract this complete project into a NEW directory, copy your own .env, install requirements in the existing environment, then start: `python -m uvicorn app.main:app --reload --port 8000`. Do not mix old and new frontend files. Force refresh with Ctrl+Shift+R.

## Notes
This is a hackathon MVP. Interview ratings are human-entered; approval concerns simulated outreach, not automatic hiring. ATS scores are estimates. Full live integration tests require your PostgreSQL and AI provider.
