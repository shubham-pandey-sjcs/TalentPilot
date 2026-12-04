# Job-scoped candidate decisions

- One global candidate profile can be linked to many saved jobs.
- `hiring_job_candidates` already has primary key `(job_id,candidate_id)`.
- Every new LangGraph journey now records `job_id` explicitly.
- The job statuses and selected directory now resolve journeys by `job_id`, not matching role title/JD.
- A candidate may be selected for Job A and rejected for Job B without cross-job leakage.
- Re-evaluation creates another journey; latest journey determines current job status; old attempts remain in history.
- Legacy journeys are backfilled only if exactly one saved job matches title and JD and the candidate was linked to it. Ambiguous historical journeys are intentionally not assigned to a job.
- Starting a job evaluation no longer changes the global candidate status.
- Test with two jobs sharing a title and one candidate.
