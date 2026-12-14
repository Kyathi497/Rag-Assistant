from functools import lru_cache
from typing import Protocol

from fastembed import TextEmbedding

from app.config import Settings

# bge models are trained to see this before a search query (not before documents).
_QUERY_PREFIX = "Represent this sentence for searching relevant passages: "


class Embedder(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]:
        """Embeds document chunks."""
        ...

    def embed_query(self, query: str) -> list[float]:
        """Embeds a search query."""
        ...


@lru_cache(maxsize=2)
def _load_model(name: str) -> TextEmbedding:
    # Loading takes a few seconds (and downloads the model on first use), so it
    # is done once per process.
    return TextEmbedding(model_name=name)


class LocalEmbedder:
    """Runs the embedding model on this machine (ONNX, CPU). No API key needed."""

    def __init__(self, settings: Settings) -> None:
        self._batch = settings.embed_batch_size
        self._model = _load_model(settings.embed_model)

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [v.tolist() for v in self._model.embed(texts, batch_size=self._batch)]

    def embed_query(self, query: str) -> list[float]:
        return self.embed([_QUERY_PREFIX + query])[0]
