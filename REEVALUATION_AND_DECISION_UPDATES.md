# Re-evaluation and decision revision

- Rejected candidate can request a new evaluation for the same job.
- The next screening creates a fresh journey, with separate approval, question outcomes and final decision.
- Questions are persisted by journey; later attempts rotate skill-specific scenarios and avoid exact repeats from saved prior questions.
- AI-generated questions are retained for first attempts when available. Later attempts use varied job-criteria-based questions without extra LLM calls.
- A saved final decision has an Update saved decision form. Every revision is recorded in hiring_decision_revisions.
- Selection after a rejection at human review requires re-evaluation and interview, not merely editing the rejection.
- Current status is derived from the latest job-specific journey; historical attempts remain in PostgreSQL.
- New tables are created during application startup. Back up PostgreSQL first.
- Tests: JavaScript syntax, Python compilation, ZIP integrity. Live PostgreSQL/OpenRouter integration has not been run.
