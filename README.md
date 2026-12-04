# TalentPilot AI
### Agentic AI-Powered Recruitment & Candidate Evaluation Platform

Demo link: https://youtu.be/YvqC5jBEWqY?si=3ulnGcBhaeC0sCzn

**AgentForge 2026 Hackathon Submission**

TalentPilot AI is an AI-assisted recruitment platform designed to simplify technical hiring through intelligent job creation, evidence-based résumé evaluation, personalized interview questions, and structured hiring decisions.

## Key Features

- **AI Job Builder:** Define job requirements, technical skills, experience, and evaluation criteria.
- **Intelligent Résumé Screening:** Analyze candidates against specific job requirements.
- **Evidence-Based Evaluation:** Identify matching skills and potential gaps using résumé evidence.
- **AI Interview Planning:** Generate job-specific and candidate-specific technical questions.
- **Evaluation Decisions:** Approve or reject candidates before proceeding to interviews.
- **Interview Management:** Record answers, ratings, and feedback.
- **Candidate Re-evaluation:** Create new assessment attempts while preserving previous results.
- **Decision History:** Track hiring outcomes and decision updates.
- **Job Management:** Configure job expiry, archive jobs, and manage active positions.
- **Candidate Directory:** Reuse candidate profiles across multiple job applications.

## Technology Stack

| Component | Technology |
|---|---|
| Backend | Python, FastAPI |
| AI Workflow | LangGraph |
| LLM | OpenRouter / Google Gemini integration |
| Database | PostgreSQL |
| Vector Database | pgvector |
| PDF Processing | PyMuPDF |
| Frontend | HTML, CSS, JavaScript |
| Infrastructure | Docker Compose |

## Architecture

Recruiter Dashboard  
↓  
FastAPI Backend  
↓  
LangGraph AI Workflow  
↓  
Job Analysis → Evidence Retrieval → Candidate Evaluation → Interview Planning  
↓  
Evaluation Approval → Interview → Final Decision  
↓  
PostgreSQL + pgvector

## Getting Started

1. Clone the repository.
2. Create a Python virtual environment.
3. Install dependencies:

   `pip install -r requirements.txt`

4. Create `.env` using `.env.example` and configure your own credentials.
5. Start PostgreSQL:

   `docker compose up -d`

6. Run the backend:

   `python -m uvicorn app.main:app --reload --port 8000`

7. Open the application:

   `http://localhost:8000/dashboard/`

## Demo

Add your recorded product demonstration here.

**Demo Video:** [Add video link]

## Screenshots

Add screenshots of:
- Welcome dashboard
- AI Job Builder
- Candidate evaluation
- Interview questions
- Final hiring decision
- Admin job management

## Important Notes

TalentPilot AI is a hackathon prototype. Evaluation scores are estimates, not official employer ATS results. Hiring decisions remain under recruiter control, and candidate outreach is simulated.

## Future Improvements

- Recruiter authentication and role-based access
- Interview scheduling and calendar integration
- Advanced evaluation analytics
- More robust AI evaluation and monitoring
- Production-grade security and deployment

## Team

**Team / Developer:** shubham pandey

**Hackathon:** AgentForge 2026
