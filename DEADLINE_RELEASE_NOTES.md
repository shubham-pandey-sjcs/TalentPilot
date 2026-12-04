# TalentPilot AI — deadline build

## Hiring workflow
1. Create or resume a persistent job in Hiring Pipeline.
2. Upload or select candidates and evaluate against its JD.
3. Inspect ATS readiness, JD match, gaps and suggestions.
4. Review evidence and use the existing LangGraph human approval gate.
5. Open a candidate journey to record interview answers, human ratings, reviewer notes and a final decision.

## Important
- Existing `.env` and PostgreSQL data are retained; ZIP excludes secrets.
- New PostgreSQL tables are created on startup. Back up the database before deploying.
- Existing workflow approval is distinct from final hiring decision.
- Interview ratings are human-entered; no unverified automatic answer grading is claimed.
- Job selection and candidate associations persist in PostgreSQL; the in-progress UI draft also uses localStorage.
- Test with your own database and OpenRouter credentials; this package has static checks, not a full live integration test.
