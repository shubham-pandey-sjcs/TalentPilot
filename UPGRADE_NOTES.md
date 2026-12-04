# TalentPilot AI — Integrated Candidate Evaluation + ATS Report

## What's new
- Each completed candidate journey now displays an expanded **Resume intelligence · ATS estimate & improvement plan** section inside the evaluation history card.
- Two separate scores: heuristic ATS readiness and JD keyword coverage (N/A when no recognized JD keywords are provided).
- Organized scoring methodology, strengths, supported keyword matches, missing JD keywords, and prioritized improvements.
- The standalone **Resume & ATS Coach** reuses the same report layout and retains optional AI-generated suggestions.
- Existing candidate approval, journey history, resume ingestion, and database tables remain unchanged.

## Install on Windows
1. **Back up your working project.** Extract this ZIP to a new folder or copy the changed source files into your existing project.
2. Keep your existing `.env` file; this ZIP intentionally excludes credentials.
3. Keep your existing Windows `.venv` and dependencies, or install from `requirements.txt` if starting fresh.
4. Start PostgreSQL as before, then run `python -m uvicorn app.main:app --reload --port 8000` from the project directory.
5. Open `http://localhost:8000/dashboard/`, select **Candidates**, open a profile, and open **Journey & history**. Existing completed journeys will show the ATS report. The **Resume & ATS Coach** tab also displays the revised report.

## Limitations
- ATS score is an **estimated heuristic**, not a commercial ATS parser result.
- JD match is **keyword coverage**, not proof of competence or suitability. Missing keywords indicate absence in extracted text, not necessarily missing skills.
- No PDF visual-layout parsing or direct verification of experience. Recommendations must be checked against the candidate's real history.
- Requires the existing database and external LLM services for full AI evaluation; the heuristic ATS report itself does not need an LLM.
