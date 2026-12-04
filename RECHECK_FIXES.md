# Interview workflow recheck

Fixed a confirmed Pydantic 422: unanswered questions were sent with answer="" but InterviewInput.answer required min_length=1.

The interview screen now shows one card per question with Answered / Unanswered, answer, notes, rating and a save/update action. Outcomes are reloaded from PostgreSQL. Final hire/shortlist requires all questions marked and at least one answered; reject/hold remain available. Final decisions are immutable once saved.

Testing performed: JS syntax, Python compilation, FastAPI route inspection, ZIP integrity. Live PostgreSQL/OpenRouter testing requires your environment.
