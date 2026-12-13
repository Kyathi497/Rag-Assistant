import re
from dataclasses import dataclass

from app.ingestion.embed import Embedder
from app.rag.llm import ChatModel
from app.rag.prompt import build_messages
from app.retrieval.search import ChunkSearcher, Hit, Scope, hybrid_search

NOT_FOUND = "I could not find this in the available documents."
_CITE = re.compile(r"\[(\d+)\]")


@dataclass(frozen=True)
class Citation:
    number: int
    hit: Hit
    title: str


@dataclass(frozen=True)
class Answer:
    text: str
    citations: list[Citation]


def answer_question(
    *,
    question: str,
    scopes: list[Scope],
    titles: dict[str, str],
    embedder: Embedder,
    searcher: ChunkSearcher,
    llm: ChatModel,
    top_k: int = 5,
    candidates: int = 20,
    rrf_k: int = 60,
    history: list[tuple[str, str]] | None = None,
) -> Answer:
    """Finds the best chunks, asks the model to answer from them, and returns
    the answer with only the sources it actually cited."""
    hits = hybrid_search(
        query=question,
        scopes=scopes,
        embedder=embedder,
        searcher=searcher,
        top_k=top_k,
        candidates=candidates,
        rrf_k=rrf_k,
    )
    if not hits:
        return Answer(NOT_FOUND, [])  # nothing to ground an answer on: skip the model

    text = llm.complete(build_messages(question, hits, titles, history))
    cited = sorted({int(n) for n in _CITE.findall(text)})
    citations = [
        Citation(n, hits[n - 1], titles.get(hits[n - 1].document_id, "Document"))
        for n in cited
        if 1 <= n <= len(hits)  # the model may invent a number; ignore it
    ]
    return Answer(text, citations)
