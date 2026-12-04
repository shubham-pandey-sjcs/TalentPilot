# TalentPilot AI — Job Studio & Candidate Workflow

## Updated navigation
- **Define Job** (`/dashboard/#jobs`) is now a separate page containing the full Dynamic AI Job & Evaluation Builder.
- **Hiring Pipeline** (`/dashboard/#pipeline`) begins at Add Candidates. Choose a new or existing job from the saved job suggestions.
- Only one candidate is active in the guided pipeline at a time.
- Candidate-specific stages: screen, review, interview answers, final decision.
- **Candidates** shows job-scoped final decisions; **Selected Candidates** lists shortlisted/hired candidates.

## Re-evaluation
- Re-evaluate is offered for a candidate rejected in human review or the final decision, either from the candidate directory or from the job's candidate list.
- The backend verifies the rejection before authorizing a new evaluation attempt.
- The new attempt uses a new journey and does not overwrite the previous rejection or interview history.
- A re-evaluation can invoke the configured AI provider and may incur another API request; simply viewing a saved report does not.

## Duplicate protection
- Existing candidate names (case-insensitive, whitespace-normalized) and exact PDF file SHA-256 hashes are checked before inserting a new candidate.
- The API responds with HTTP 409 and an explanatory message; recruiters should select the existing candidate instead.
- Existing duplicate names in legacy database records are not deleted automatically.
- PDF hashes are stored for new uploads. Legacy PDFs uploaded before this update have no stored hash, so identical-file detection cannot be retroactive without their original bytes; name checks still apply.
- Duplicate checks are not proof of real-world identity: two people with the same name may need an admin resolution process.

## Final submission
- Saving the final decision displays a personalized success page with the candidate name, a single final-status badge, and links to Candidates, Selected Candidates, or the next candidate.
- Intermediate 'approved for interview' does not appear as a second badge after a final decision.

## Deployment
1. Extract into a new folder; copy your original `.env` into the project root.
2. Preserve your PostgreSQL data. Startup adds a nullable `resume_sha256` column and a partial unique index.
3. Start `python -m uvicorn app.main:app --reload --port 8000` from the project root.
4. Open `http://localhost:8000/dashboard/#jobs` or `#pipeline` and hard refresh (`Ctrl+Shift+R`).
5. Test creating a job, choosing it, uploading one candidate, rejecting a duplicate, completing an interview, saving a final decision, and re-evaluating a rejected candidate.

## Verification scope
Static JavaScript syntax, Python compilation, DOM uniqueness, and a headless browser navigation smoke test passed. Live PostgreSQL, embedding, and OpenRouter flows have **not** been tested in this environment. Please test against a backup database before deploying.
