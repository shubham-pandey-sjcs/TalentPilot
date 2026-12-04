# Candidate-specific interview questions

- Questions are generated and frozen per evaluation journey in `hiring_interview_questions`.
- Candidate ID, job ID, and evaluation attempt form a deterministic SHA-256 seed. This changes skill ordering, question styles, and scenarios across candidates and attempts.
- Existing AI-generated plans are retained and supplemented with a candidate-specific question.
- Existing saved questions and recorded answers are never overwritten.
- Re-evaluation, decision revision, and job-specific screening protections from the preceding release are retained.
- Question generation is rule-based and does not trigger an extra LLM request.
- Note: distinct question sets are intended, but coincidental overlaps are possible for candidates sharing a small skills list.
