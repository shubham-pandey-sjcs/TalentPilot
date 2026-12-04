# Guided Hiring Pipeline

Open `/dashboard/#pipeline` (now the default). Follow: **Define job → Add candidates → Screen & score → Review & approve**.

The pipeline reuses the existing backend endpoints: `POST /candidates/upload`, `POST /resume-intelligence/candidates/{id}/review`, and `POST /journeys/start`. The job draft and selected candidate IDs are stored in this browser only; candidate journeys and evaluations remain in the existing database.

Scores are heuristic estimates, not scores returned by a real employer ATS. AI outputs and suggested CV changes require human verification.

The existing journey detail supports AI-generated interview questions and human approval for simulated outreach. **Interview answer capture/scoring and durable job requisition management are not implemented in this version**; they require new backend data models and APIs.

Keep your existing `.env` locally; it is excluded from this ZIP. Run the existing server and database as before.
