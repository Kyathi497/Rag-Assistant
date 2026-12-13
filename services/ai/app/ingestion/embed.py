from typing import Protocol

from langchain_openai import OpenAIEmbeddings

from app.config import Settings


class Embedder(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]: ...


class OpenAIEmbedder:
    def __init__(self, settings: Settings) -> None:
        self._batch = settings.embed_batch_size
        self._client = OpenAIEmbeddings(
            model=settings.openai_embed_model,
            api_key=settings.openai_api_key or None,
            max_retries=3,
        )

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), self._batch):
            batch = texts[start : start + self._batch]
            vectors.extend(self._client.embed_documents(batch))
        return vectors
