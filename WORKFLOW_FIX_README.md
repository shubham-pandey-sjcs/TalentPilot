# Single-pass job-first workflow

1. Hiring Pipeline > Define Job now includes Dynamic AI Job & Evaluation Builder, with domain, stack, experience range, skills, priorities, additional requirements and Generate JD & AI criteria.
2. Save job stores approved configuration in PostgreSQL (new nullable JSONB column added automatically).
3. Add candidates, then screen. Resume ATS checks run without a second AI suggestions request; the LangGraph candidate evaluation runs once.
4. A saved journey for the same candidate and identical JD is reused, rather than re-running the AI workflow.
5. Candidate Journey page now displays history only; it no longer creates a second job configuration.
6. Approval, interview answers and decisions remain available in the pipeline.

Back up the current project and database. Keep the existing .env file. Run one end-to-end smoke test in your own environment.
