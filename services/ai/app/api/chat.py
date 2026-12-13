from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.config import Settings, get_settings
from app.ingestion.embed import OpenAIEmbedder
from app.rag.answer import answer_question
from app.rag.llm import GrokChat
from app.retrieval.search import PostgresChunkSearcher, Scope
from app.security import require_internal_token

router = APIRouter(dependencies=[Depends(require_internal_token)])


class ChatScope(BaseModel):
    document_id: str
    version: Annotated[int, Field(ge=1)]
    title: Annotated[str, Field(max_length=200)] = "Document"


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: Annotated[str, Field(max_length=8000)]


class ChatRequest(BaseModel):
    question: Annotated[str, Field(min_length=1, max_length=1000)]
    # The document versions this user may see. Decided by the API, never by the client.
    scopes: Annotated[list[ChatScope], Field(max_length=5000)]
    top_k: Annotated[int, Field(ge=1, le=10)] = 5
    # Earlier turns of this conversation, oldest first. Context only.
    history: Annotated[list[ChatTurn], Field(max_length=10)] = []


class CitationOut(BaseModel):
    number: int
    chunk_id: str
    document_id: str
    version: int
    title: str
    page: int | None
    heading: str | None
    snippet: str


class ChatResponse(BaseModel):
    answer: str
    citations: list[CitationOut]


@router.post("/chat")
def chat(
    req: ChatRequest, settings: Annotated[Settings, Depends(get_settings)]
) -> ChatResponse:
    if not settings.xai_api_key:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Chat is not configured"
        )
    result = answer_question(
        question=req.question,
        scopes=[Scope(s.document_id, s.version) for s in req.scopes],
        titles={s.document_id: s.title for s in req.scopes},
        embedder=OpenAIEmbedder(settings),
        searcher=PostgresChunkSearcher(settings.database_url),
        llm=GrokChat(settings),
        top_k=req.top_k,
        history=[(t.role, t.content) for t in req.history],
        candidates=settings.search_candidates,
        rrf_k=settings.rrf_k,
    )
    return ChatResponse(
        answer=result.text,
        citations=[
            CitationOut(
                number=c.number,
                chunk_id=c.hit.chunk_id,
                document_id=c.hit.document_id,
                version=c.hit.version,
                title=c.title,
                page=c.hit.page,
                heading=c.hit.heading,
                snippet=c.hit.content[:300],
            )
            for c in result.citations
        ],
    )
