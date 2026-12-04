# Final candidate decision markers
- Job-specific final decision badges: SELECTED (shortlist), HIRED, REJECTED, ON HOLD.
- Approval status appears as APPROVED FOR INTERVIEW before final decision.
- The candidate list fetches persisted statuses using `GET /hiring/jobs/{job_id}/candidate-statuses`.
- A final decision updates the interview page immediately and refreshes candidate badges.
- No global candidate status is overwritten; the same candidate can have a different outcome for another job.
- Reopen the saved job to see stored status markers.
- No live PostgreSQL test was possible in this environment.
