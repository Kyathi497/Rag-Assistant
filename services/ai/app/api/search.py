from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.ingestion.embed import OpenAIEmbedder
from app.retrieval.search import PostgresChunkSearcher, Scope, hybrid_search
from app.security import require_internal_token

router = APIRouter(dependencies=[Depends(require_internal_token)])


class ScopeIn(BaseModel):
    document_id: str
    version: Annotated[int, Field(ge=1)]


class SearchRequest(BaseModel):
    query: Annotated[str, Field(min_length=1, max_length=1000)]
    # The document versions this user may see. Decided by the API, never by the client.
    scopes: Annotated[list[ScopeIn], Field(max_length=5000)]
    top_k: Annotated[int, Field(ge=1, le=20)] = 5


class HitOut(BaseModel):
    chunk_id: str
    document_id: str
    version: int
    chunk_index: int
    content: str
    page: int | None
    heading: str | None
    score: float


@router.post("/search")
def search(
    req: SearchRequest, settings: Annotated[Settings, Depends(get_settings)]
) -> dict[str, list[HitOut]]:
    hits = hybrid_search(
        query=req.query,
        scopes=[Scope(s.document_id, s.version) for s in req.scopes],
        embedder=OpenAIEmbedder(settings),
        searcher=PostgresChunkSearcher(settings.database_url),
        top_k=req.top_k,
        candidates=settings.search_candidates,
        rrf_k=settings.rrf_k,
    )
    return {
        "hits": [
            HitOut(
                chunk_id=h.chunk_id,
                document_id=h.document_id,
                version=h.version,
                chunk_index=h.chunk_index,
                content=h.content,
                page=h.page,
                heading=h.heading,
                score=h.score,
            )
            for h in hits
        ]
    }
