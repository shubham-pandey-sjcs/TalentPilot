# One-click CV analysis

1. Back up your existing working TalentPilot folder.
2. Extract this archive into a separate folder. Copy your existing `.env` into the extracted project root. Do not publish `.env`.
3. Use the same installed dependencies, database and environment as your working application.
4. Run `python -m uvicorn app.main:app --reload --port 8000` from the project root.
5. Open `http://localhost:8000/dashboard/`. In Candidate intake, enter the name, choose a PDF and click **Upload & Analyze CV**.
6. The ATS readiness estimate, detected skills, strengths, improvement priorities and optional AI coaching appear directly on the intake page. AI coaching may be unavailable if the configured LLM provider fails; the rule-based report remains available.

No JD is required. **JD keyword match is N/A without a job description**, and is available separately in the candidate's Resume & ATS Coach. The readiness score is a heuristic, not an official employer ATS score. No hiring decision is automated by this feature.
