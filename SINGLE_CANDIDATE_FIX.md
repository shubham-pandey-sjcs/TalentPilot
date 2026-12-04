# Independent candidate processing
- Only one candidate can be active in the guided pipeline at a time (radio selection).
- Uploading a resume activates only the new candidate.
- Loading an existing job activates one candidate; other job candidates remain in PostgreSQL and can be chosen individually.
- Browser draft uses a new localStorage key to avoid reusing stale multi-selection.
- AI evaluation, approval, interview answers and final decisions remain keyed by each candidate's journey ID.
- To work on another candidate, return to Add Candidates and select them; do not click Start another job.
- This is a UI isolation fix. Full live database integration has not been tested.
