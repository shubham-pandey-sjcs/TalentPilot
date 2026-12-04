# TalentPilot AI — Clean URLs update

## Pages
- `/dashboard/` — Home
- `/dashboard/define-job` — Define Job
- `/dashboard/pipeline` — Hiring Pipeline
- `/dashboard/candidates` — Candidate Directory
- `/dashboard/selected` — Selected Candidates
- `/dashboard/admin` — Admin Console
- Other advanced tools use `/dashboard/<page>`.

Direct links and browser Back/Forward are supported. Existing `#pipeline` and `#jobs` links redirect to clean paths, and `utm_source` parameters are removed on initial load and internal navigation.

## Existing features retained
Home dashboard, job expiry and archival controls, candidate-specific interview questions, re-evaluation, approval states and decision history are carried forward from the prior project ZIP.

## Start
`python -m uvicorn app.main:app --reload --port 8000`

Open `http://localhost:8000/dashboard/`. Hard refresh with Ctrl+Shift+R if needed.

## Caveat
Python/JS syntax and archive integrity were checked; a live PostgreSQL/OpenRouter end-to-end test has not been performed.
