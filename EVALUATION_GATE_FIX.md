# Evaluation approval gate correction
- Evidence-based evaluation is persisted in candidate_journeys.evaluation JSONB.
- Existing graph checkpoints are backfilled on candidate journey reads when possible.
- Human approval checks the persisted evaluation instead of a potentially missing LangGraph checkpoint.
- Screening only reuses a journey when it contains an evaluation.
- Question templates are NOT treated as a completed AI evaluation.
- If the model never returned an evaluation, screening must be retried; inspect backend logs for OpenRouter errors.
- Existing approvals and decisions remain untouched.
- Live PostgreSQL and OpenRouter integration have not been tested.
