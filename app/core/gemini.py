
import json
import os
import random
import time

from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from openai import OpenAI
from openai import (
    APIConnectionError,
    APITimeoutError,
    InternalServerError,
    RateLimitError,
)

# Load .env from the TalentPilot project root
BASE_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BASE_DIR / ".env"

load_dotenv(dotenv_path=ENV_FILE, override=True)

EMBEDDING_MODEL = os.getenv(
    "OPENROUTER_EMBED_MODEL",
    "nvidia/nemotron-3.5-embed-1b:free",
).strip()


@lru_cache(maxsize=1)
def client() -> OpenAI:
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()

    if (
        not api_key
        or api_key == "ShubhamKey"
        or "YOUR_ACTUAL_SECRET_KEY" in api_key
    ):
        raise RuntimeError(
            "Invalid OPENROUTER_API_KEY. "
            f"Configure the complete secret in {ENV_FILE}"
        )

    return OpenAI(
        api_key=api_key,
        base_url=os.getenv(
            "OPENROUTER_BASE_URL",
            "https://openrouter.ai/api/v1",
        ),
        timeout=90.0,
        max_retries=1,
    )


def generate_json(prompt: str, schema: type):
    """Request actual structured data, validate it, and retry malformed responses."""
    from pydantic import ValidationError

    model = os.getenv("OPENROUTER_MODEL", "openrouter/free").strip()
    if not model:
        raise RuntimeError("OPENROUTER_MODEL is missing")

    # Avoid including model_json_schema(): some free models copy it verbatim.
    # An example instance is easier for small models to follow.
    from typing import get_origin, get_args

    def example_value(annotation):
        origin = get_origin(annotation)
        if origin is list:
            return ["example value"]
        if origin is dict:
            return {}
        if annotation is str:
            return "example value"
        if annotation is int:
            return 0
        if annotation is float:
            return 0.0
        if annotation is bool:
            return False
        if origin is not None and type(None) in get_args(annotation):
            return None
        return "example value"

    example = {name: example_value(field.annotation) for name, field in schema.model_fields.items()}
    field_names = list(example)
    system = (
        "You extract factual recruitment information. Reply with one JSON object "
        "containing actual values derived from the input. Never output JSON Schema, "
        "properties, required, type, or a description of fields. "
        "Do not fabricate resume evidence or qualifications."
    )
    last_error = None
    feedback = ""
    for attempt in range(3):
        try:
            user = (
                f"TASK:\n{prompt}\n\n"
                f"Output JSON keys: {', '.join(field_names)}\n"
                f"Shape example (replace ALL example values with real task results): "
                f"{json.dumps(example)}\n"
                "Return data, not a schema."
                + feedback
            )
            # Do not force JSON mode on openrouter/free: the routed model may not
            # support it reliably. We still parse and validate its output.
            response = client().chat.completions.create(
                model=model,
                messages=[{"role": "system", "content": system},
                          {"role": "user", "content": user}],
                temperature=0,
            )
            content = response.choices[0].message.content or ""
            content = content.strip()
            if content.startswith("```"):
                content = content.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
            data = json.loads(content)
            if not isinstance(data, dict) or ("properties" in data and "type" in data):
                raise ValueError("Model returned a JSON schema instead of extracted data")
            result = schema.model_validate(data)
            # Reject a response that simply parrots our placeholder example.
            if result.model_dump() == example:
                raise ValueError("Model copied the example instead of extracting data")
            return result
        except RateLimitError as exc:
            raise RuntimeError("OpenRouter quota exceeded; check model availability and credits") from exc
        except (ValidationError, ValueError, TypeError) as exc:
            last_error = exc
            feedback = ("\nPrevious answer was invalid: " + str(exc)[:450]
                        + ". Return actual values for: " + ", ".join(field_names))
        except (APIConnectionError, APITimeoutError, InternalServerError) as exc:
            last_error = exc
        if attempt < 2:
            time.sleep(min(2 ** attempt, 4) + random.random() * 0.3)
    raise RuntimeError(
        f"Structured AI extraction failed after 3 attempts: {last_error}. "
        "Use a specific OpenRouter model with reliable JSON instruction-following "
        "if openrouter/free continues to return schemas."
    )


def embed(
    text: str,
    task_type: str = "RETRIEVAL_DOCUMENT"
) -> list[float]:

    response = client().embeddings.create(
        model=EMBEDDING_MODEL,
        input=text,
        dimensions=768
    )

    values = response.data[0].embedding

    if len(values) != 768:
        raise RuntimeError(
            f"Expected 768 dimensions, got {len(values)}"
        )

    return list(values)