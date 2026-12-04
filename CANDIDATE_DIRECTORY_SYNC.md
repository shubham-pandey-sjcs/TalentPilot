# Candidate directory and selection synchronization

- The Candidates page displays each candidate with job-specific decisions from PostgreSQL.
- The Selected Candidates page lists every candidate/job pair whose final decision is `shortlist` or `hire`.
- Saving a final decision returns the recruiter to Candidates and reloads the database-backed status.
- Evaluation by itself does not count as selection; human approval and final decision are separate.
- Selecting someone for one job does not change their status for another job.
- Existing global candidate status operations remain separate and are not required for job-specific selection.
- Run the updated FastAPI server and hard-refresh the browser to load the new endpoint and frontend.
- Static validation only; live PostgreSQL integration testing has not been performed.
