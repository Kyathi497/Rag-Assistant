from typing import ClassVar

import pytest
from fastapi.testclient import TestClient

from app.ingestion.errors import IngestError
from app.ingestion.pipeline import ingest_document, resolve_inside
from app.main import app


class FakeEmbedder:
    def embed(self, texts):
        return [[0.1] * 3 for _ in texts]


class FakeStore:
    def __init__(self):
        self.calls = []

    def replace_chunks(self, document_id, version, chunks, vectors):
        assert len(chunks) == len(vectors)
        self.calls.append(("replace", document_id, version, len(chunks)))

    def delete_older_versions(self, document_id, version):
        self.calls.append(("delete_older", document_id, version))


class FakeReporter:
    def __init__(self, fail=False):
        self.events = []
        self.fail = fail

    def report(self, document_id, version, status, error=None):
        if self.fail:
            raise RuntimeError("api down")
        self.events.append((status, error))


def run(tmp_path, **overrides):
    (tmp_path / "doc").mkdir(exist_ok=True)
    (tmp_path / "doc" / "v1-a.txt").write_text("Hello policy world. " * 20)
    args = {
        "document_id": "d1",
        "version": 2,
        "storage_path": "doc/v1-a.txt",
        "mime_type": "text/plain",
        "storage_dir": tmp_path,
        "embedder": FakeEmbedder(),
        "store": FakeStore(),
        "reporter": FakeReporter(),
        **overrides,
    }
    return args, ingest_document(**args)


def test_success_stores_then_reports_ready_then_drops_old_version(tmp_path):
    args, count = run(tmp_path)
    assert count >= 1
    assert args["store"].calls == [
        ("replace", "d1", 2, count),
        ("delete_older", "d1", 2),
    ]
    assert args["reporter"].events == [("READY", None)]


def test_bad_file_reports_failed_and_keeps_old_chunks(tmp_path):
    args = {"storage_path": "doc/missing.txt"}
    # nothing stored, old version untouched
    store = FakeStore()
    reporter = FakeReporter()
    with pytest.raises(IngestError):
        run(tmp_path, store=store, reporter=reporter, **args)
    assert store.calls == []
    assert reporter.events[0][0] == "FAILED"
    assert "missing" in reporter.events[0][1]


def test_unexpected_error_gives_generic_reason(tmp_path):
    class Boom:
        def embed(self, texts):
            raise ConnectionError("secret-internal-host:443 refused")

    reporter = FakeReporter()
    with pytest.raises(ConnectionError):
        run(tmp_path, embedder=Boom(), reporter=reporter)
    status, error = reporter.events[0]
    assert status == "FAILED"
    assert "secret" not in error


def test_failure_report_errors_do_not_hide_the_real_error(tmp_path):
    with pytest.raises(IngestError):
        run(tmp_path, storage_path="doc/missing.txt", reporter=FakeReporter(fail=True))


def test_path_cannot_escape_storage(tmp_path):
    with pytest.raises(IngestError, match="Invalid"):
        resolve_inside(tmp_path, "../../etc/passwd")
    assert resolve_inside(tmp_path, "a/b.pdf").is_relative_to(tmp_path.resolve())


class TestIngestEndpoint:
    body: ClassVar[dict] = {
        "document_id": "d1",
        "version": 1,
        "storage_path": "d1/v1-a.pdf",
        "mime_type": "application/pdf",
    }

    def test_requires_the_internal_token(self):
        client = TestClient(app)
        assert client.post("/ingest", json=self.body).status_code == 401
        res = client.post("/ingest", json=self.body, headers={"x-internal-token": "x"})
        assert res.status_code == 401

    def test_queues_the_job(self, monkeypatch):
        queued = []
        from app import worker

        monkeypatch.setattr(worker.ingest_task, "delay", lambda *a: queued.append(a))
        res = TestClient(app).post(
            "/ingest", json=self.body, headers={"x-internal-token": "test-token"}
        )
        assert res.status_code == 202
        assert queued == [("d1", 1, "d1/v1-a.pdf", "application/pdf")]

    def test_rejects_a_bad_version(self):
        res = TestClient(app).post(
            "/ingest",
            json={**self.body, "version": 0},
            headers={"x-internal-token": "test-token"},
        )
        assert res.status_code == 422

    def test_health_is_open(self):
        assert TestClient(app).get("/health").json() == {"status": "ok"}
