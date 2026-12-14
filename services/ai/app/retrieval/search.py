"""Hybrid search: vector similarity + full-text search over allowed chunks."""

from dataclasses import dataclass
from typing import Protocol

import numpy as np
import psycopg
from pgvector.psycopg import register_vector

from app.ingestion.embed import Embedder
from app.retrieval.fusion import reciprocal_rank_fusion


@dataclass(frozen=True)
class Scope:
    """One document version the caller may search. The API decides this list."""

    document_id: str
    version: int


@dataclass(frozen=True)
class Hit:
    chunk_id: str
    document_id: str
    version: int
    chunk_index: int
    content: str
    page: int | None
    heading: str | None
    score: float = 0.0


class ChunkSearcher(Protocol):
    def vector_search(
        self, embedding: list[float], scopes: list[Scope], limit: int
    ) -> list[Hit]: ...

    def text_search(self, query: str, scopes: list[Scope], limit: int) -> list[Hit]: ...


def hybrid_search(
    *,
    query: str,
    scopes: list[Scope],
    embedder: Embedder,
    searcher: ChunkSearcher,
    top_k: int = 5,
    candidates: int = 20,
    rrf_k: int = 60,
) -> list[Hit]:
    """Runs both searches, fuses their rankings and returns the best top_k chunks."""
    if not scopes or not query.strip():
        return []
    embedding = embedder.embed_query(query)
    by_vector = searcher.vector_search(embedding, scopes, candidates)
    by_text = searcher.text_search(query, scopes, candidates)

    by_id = {h.chunk_id: h for h in [*by_text, *by_vector]}
    fused = reciprocal_rank_fusion(
        [[h.chunk_id for h in by_vector], [h.chunk_id for h in by_text]], k=rrf_k
    )
    return [
        Hit(**{**by_id[chunk_id].__dict__, "score": round(score, 6)})
        for chunk_id, score in fused[:top_k]
    ]


# Only rows whose (document, version) pair is in the caller's list can match.
_SCOPE_JOIN = (
    "JOIN unnest(%(docs)s::text[], %(vers)s::int[]) AS s(doc_id, ver)"
    ' ON c."documentId" = s.doc_id AND c."documentVersion" = s.ver'
)
_COLUMNS = (
    'c."id", c."documentId", c."documentVersion", c."chunkIndex", c."content",'
    ' c."pageNumber", c."heading"'
)


class PostgresChunkSearcher:
    def __init__(self, database_url: str) -> None:
        # Prisma's URL may carry ?schema=public, which libpq does not know.
        self._url = database_url.split("?", 1)[0]

    def _connect(self) -> psycopg.Connection:
        conn = psycopg.connect(self._url)
        register_vector(conn)
        return conn

    @staticmethod
    def _scope_params(scopes: list[Scope]) -> dict[str, list]:
        return {
            "docs": [s.document_id for s in scopes],
            "vers": [s.version for s in scopes],
        }

    def vector_search(
        self, embedding: list[float], scopes: list[Scope], limit: int
    ) -> list[Hit]:
        sql = (
            f'SELECT {_COLUMNS} FROM "Chunk" c {_SCOPE_JOIN} '
            'WHERE c."embedding" IS NOT NULL '
            'ORDER BY c."embedding" <=> %(vec)s LIMIT %(limit)s'
        )
        params = {
            **self._scope_params(scopes),
            "vec": np.array(embedding, dtype=np.float32),
            "limit": limit,
        }
        return self._run(sql, params)

    def text_search(self, query: str, scopes: list[Scope], limit: int) -> list[Hit]:
        # websearch_to_tsquery accepts plain user text and never raises on odd input.
        sql = (
            f'SELECT {_COLUMNS} FROM "Chunk" c {_SCOPE_JOIN}, '
            "websearch_to_tsquery('english', %(q)s) AS tsq "
            'WHERE c."tsv" @@ tsq ORDER BY ts_rank_cd(c."tsv", tsq) DESC LIMIT %(limit)s'
        )
        params = {**self._scope_params(scopes), "q": query, "limit": limit}
        return self._run(sql, params)

    def _run(self, sql: str, params: dict) -> list[Hit]:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(sql, params)
            return [Hit(*row) for row in cur.fetchall()]
