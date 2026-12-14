import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.retrieval.fusion import reciprocal_rank_fusion
from app.retrieval.search import Hit, Scope, hybrid_search


def hit(chunk_id: str, doc: str = "d1") -> Hit:
    return Hit(chunk_id, doc, 1, 0, f"text {chunk_id}", 1, None)


class FakeEmbedder:
    def __init__(self):
        self.texts = None

    def embed(self, texts):
        self.texts = texts
        return [[0.5, 0.5, 0.5] for _ in texts]

    def embed_query(self, query):
        self.texts = [query]
        return [0.5, 0.5, 0.5]


class FakeSearcher:
    def __init__(self, vector=(), text=()):
        self.vector, self.text = list(vector), list(text)
        self.seen_scopes = []

    def vector_search(self, embedding, scopes, limit):
        self.seen_scopes.append(scopes)
        return self.vector[:limit]

    def text_search(self, query, scopes, limit):
        self.seen_scopes.append(scopes)
        return self.text[:limit]


SCOPES = [Scope("d1", 1)]


def test_fusion_puts_items_found_by_both_lists_first():
    fused = reciprocal_rank_fusion([["a", "b", "c"], ["c", "d"]])
    assert fused[0][0] == "c"
    assert {item for item, _ in fused} == {"a", "b", "c", "d"}


def test_fusion_scores_follow_the_formula():
    ((item, score),) = reciprocal_rank_fusion([["a"]], k=60)
    assert item == "a"
    assert score == pytest.approx(1 / 61)


def test_fusion_handles_empty_lists():
    assert reciprocal_rank_fusion([[], []]) == []


def test_hybrid_merges_both_searches_and_respects_top_k():
    searcher = FakeSearcher(
        vector=[hit("a"), hit("b"), hit("c")], text=[hit("c"), hit("d")]
    )
    hits = hybrid_search(
        query="leave policy",
        scopes=SCOPES,
        embedder=FakeEmbedder(),
        searcher=searcher,
        top_k=2,
    )
    assert hits[0].chunk_id == "c"  # found by both searches
    assert len(hits) == 2
    assert all(h.score > 0 for h in hits)


def test_hybrid_embeds_the_query_and_passes_scopes_through():
    embedder, searcher = FakeEmbedder(), FakeSearcher(vector=[hit("a")])
    hybrid_search(
        query="vpn setup", scopes=SCOPES, embedder=embedder, searcher=searcher
    )
    assert embedder.texts == ["vpn setup"]
    assert searcher.seen_scopes == [SCOPES, SCOPES]


def test_hybrid_returns_nothing_without_scopes_or_query():
    searcher = FakeSearcher(vector=[hit("a")], text=[hit("a")])
    for query, scopes in [("hello", []), ("   ", SCOPES)]:
        assert (
            hybrid_search(
                query=query, scopes=scopes, embedder=FakeEmbedder(), searcher=searcher
            )
            == []
        )
    assert searcher.seen_scopes == []  # the database is never asked


def test_search_endpoint_requires_the_internal_token():
    client = TestClient(app)
    body = {"query": "x", "scopes": []}
    assert client.post("/search", json=body).status_code == 401
    bad = client.post("/search", json=body, headers={"x-internal-token": "nope"})
    assert bad.status_code == 401


def test_search_endpoint_returns_hits(monkeypatch):
    import app.api.search as route

    searcher = FakeSearcher(vector=[hit("a")], text=[hit("a")])
    monkeypatch.setattr(route, "LocalEmbedder", lambda settings: FakeEmbedder())
    monkeypatch.setattr(route, "PostgresChunkSearcher", lambda url: searcher)
    resp = TestClient(app).post(
        "/search",
        json={"query": "leave", "scopes": [{"document_id": "d1", "version": 1}]},
        headers={"x-internal-token": "test-token"},
    )
    assert resp.status_code == 200
    (found,) = resp.json()["hits"]
    assert found["chunk_id"] == "a" and found["document_id"] == "d1"
    assert searcher.seen_scopes[0] == [Scope("d1", 1)]


def test_search_endpoint_rejects_bad_input():
    resp = TestClient(app).post(
        "/search",
        json={"query": "", "scopes": []},
        headers={"x-internal-token": "test-token"},
    )
    assert resp.status_code == 422
