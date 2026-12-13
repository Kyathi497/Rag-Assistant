"""Writes chunks to Postgres. The Chunk table is owned by the API's Prisma schema."""

from typing import Protocol

import numpy as np
import psycopg
from pgvector.psycopg import register_vector

from app.ingestion.chunk import Chunk


class ChunkStore(Protocol):
    def replace_chunks(
        self,
        document_id: str,
        version: int,
        chunks: list[Chunk],
        vectors: list[list[float]],
    ) -> None: ...

    def delete_older_versions(self, document_id: str, version: int) -> None: ...


class PostgresChunkStore:
    def __init__(self, database_url: str) -> None:
        # Prisma's URL may carry ?schema=public, which libpq does not know.
        self._url = database_url.split("?", 1)[0]

    def _connect(self) -> psycopg.Connection:
        conn = psycopg.connect(self._url)
        register_vector(conn)
        return conn

    def replace_chunks(
        self,
        document_id: str,
        version: int,
        chunks: list[Chunk],
        vectors: list[list[float]],
    ) -> None:
        """Replaces this version's chunks in one transaction, so a re-run never
        leaves a half-written set behind. Other versions are left alone."""
        rows = [
            (
                document_id,
                version,
                c.index,
                c.content,
                c.token_count,
                c.page,
                c.heading,
                np.array(vec, dtype=np.float32),
            )
            for c, vec in zip(chunks, vectors, strict=True)
        ]
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                'DELETE FROM "Chunk" WHERE "documentId" = %s AND "documentVersion" = %s',
                (document_id, version),
            )
            cur.executemany(
                'INSERT INTO "Chunk" ("documentId", "documentVersion", "chunkIndex",'
                ' "content", "tokenCount", "pageNumber", "heading", "embedding")'
                " VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
                rows,
            )

    def delete_older_versions(self, document_id: str, version: int) -> None:
        with self._connect() as conn:
            conn.execute(
                'DELETE FROM "Chunk" WHERE "documentId" = %s AND "documentVersion" < %s',
                (document_id, version),
            )
