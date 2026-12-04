"""Technology-neutral, deterministic job configuration and evaluation instructions.
No external model call is needed to build a reproducible job description.
"""
from typing import Literal
from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator, model_validator

router = APIRouter(prefix='/job-builder', tags=['Job configuration'])

ROLE_CATALOG = {
    'Backend Engineering': {'Java / Spring Boot': ['Java','Spring Boot','REST APIs','SQL','Microservices','Docker'], 'Python / FastAPI': ['Python','FastAPI','PostgreSQL','REST APIs','Docker'], 'Node.js / TypeScript': ['Node.js','TypeScript','REST APIs','PostgreSQL']},
    'Frontend Engineering': {'React / Next.js':['JavaScript','TypeScript','React','Next.js','Accessibility'], 'Angular':['TypeScript','Angular','RxJS','Testing']},
    'Data & AI': {'Generative AI / LLM':['Python','LLMs','RAG','Vector Databases','Model Evaluation'], 'Data Engineering':['Python','SQL','Spark','Airflow','ETL'], 'Machine Learning':['Python','PyTorch','Model Evaluation','MLOps']},
    'Cloud & DevOps': {'DevOps / Kubernetes':['Docker','Kubernetes','Terraform','CI/CD','Observability'], 'AWS Cloud':['AWS','IAM','Networking','Terraform','Monitoring']},
    'Quality & Security': {'QA Automation':['Selenium','Playwright','API Testing','Test Automation'], 'Application Security':['Threat Modeling','OWASP','Secure SDLC']},
    'Other': {'Custom Technology Stack': []},
}
PRIORITIES = ['Technical expertise','Production experience','System design','Coding & problem solving','Cloud & deployment','Communication','Leadership','Testing & quality']

class JobConfig(BaseModel):
    domain: str = Field(min_length=2,max_length=100)
    technology: str = Field(min_length=2,max_length=100)
    role_title: str = Field(min_length=2,max_length=180)
    min_experience: int = Field(ge=0,le=40)
    max_experience: int | None = Field(default=None,ge=0,le=40)
    required_skills: list[str] = Field(min_length=1,max_length=30)
    priorities: list[str] = Field(default_factory=lambda:['Technical expertise','Production experience'],max_length=8)
    additional_requirements: str = Field(default='',max_length=3000)

    @field_validator('required_skills','priorities')
    @classmethod
    def normalize_list(cls,values):
        cleaned=[v.strip() for v in values]
        if any(not v or len(v)>80 for v in cleaned):
            raise ValueError('Each item must contain 1–80 characters')
        if len(set(v.casefold() for v in cleaned))!=len(cleaned):
            raise ValueError('Duplicate items are not allowed')
        return cleaned

    @model_validator(mode='after')
    def validate_config(self):
        if self.max_experience is not None and self.max_experience < self.min_experience:
            raise ValueError('Maximum experience must be at least minimum experience')
        if self.domain not in ROLE_CATALOG:
            raise ValueError('Unknown domain')
        if self.technology not in ROLE_CATALOG[self.domain]:
            raise ValueError('Technology does not belong to the selected domain')
        if any(x not in PRIORITIES for x in self.priorities):
            raise ValueError('Unsupported evaluation priority')
        return self


def build_job_description(config:JobConfig)->str:
    years=f'{config.min_experience}+' if config.max_experience is None else f'{config.min_experience}–{config.max_experience}'
    parts=[f'We are hiring a {config.role_title} specializing in {config.technology} ({config.domain}), with {years} years of relevant experience.',
           'Required competencies:\n'+'\n'.join('- '+x for x in config.required_skills),
           'Evaluation priorities:\n'+'\n'.join('- '+x for x in config.priorities)]
    if config.additional_requirements.strip():
        parts.append('Additional requirements:\n'+config.additional_requirements.strip())
    parts.append('Evaluate each requirement using evidence from the candidate resume. Distinguish demonstrated, unclear, and not demonstrated qualifications. Do not infer unsupported experience. Generate candidate-specific interview questions; a human makes final hiring decisions.')
    return '\n\n'.join(parts)


def build_agent_instructions(config:JobConfig)->str:
    return ('EVALUATION CONFIGURATION (recruiter-approved; not candidate evidence):\n'
            f'Role: {config.role_title}\nDomain: {config.domain}\nTechnology: {config.technology}\n'
            f'Experience range: {config.min_experience} to {config.max_experience if config.max_experience is not None else "unbounded"} years\n'
            'Required skills: '+', '.join(config.required_skills)+'\n'
            'Evaluation priorities: '+', '.join(config.priorities)+'\n'
            'For each skill cite source resume evidence where available, mark unknowns as unclear, and generate tailored technical and behavioral interview questions. Never fabricate credentials or make the final hiring decision.')

@router.get('/catalog')
def catalog():
    return {'domains':ROLE_CATALOG,'priorities':PRIORITIES}

@router.post('/preview')
def preview(config:JobConfig):
    return {'job_description':build_job_description(config),'evaluation_instructions':build_agent_instructions(config),'configuration':config.model_dump()}
