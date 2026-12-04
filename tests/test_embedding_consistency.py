from types import SimpleNamespace

from app.core import gemini


def test_resume_and_query_embeddings_use_the_same_model(monkeypatch):
    models = []

    class FakeEmbeddings:
        def create(self, **kwargs):
            models.append(kwargs["model"])
            return SimpleNamespace(
                data=[SimpleNamespace(embedding=[0.0] * 768)]
            )

    monkeypatch.setattr(
        gemini,
        "client",
        lambda: SimpleNamespace(embeddings=FakeEmbeddings()),
    )
    monkeypatch.setattr(gemini, "EMBEDDING_MODEL", "test-embedding-model")

    gemini.embed("resume text")
    gemini.embed("job requirements")

    assert models == ["test-embedding-model", "test-embedding-model"]
