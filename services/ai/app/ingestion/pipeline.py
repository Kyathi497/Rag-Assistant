import logging
from pathlib import Path

from app.callbacks import StatusReporter
from app.ingestion.chunk import chunk_sections
from app.ingestion.embed import Embedder
from app.ingestion.errors import IngestError
from app.ingestion.parse import parse_file
from app.ingestion.store import ChunkStore

log = logging.getLogger(__name__)


def resolve_inside(root: Path, relative: str) -> Path:
    """The stored path must stay inside the storage folder."""
    root = root.resolve()
    full = (root / relative).resolve()
    if not full.is_relative_to(root):
        raise IngestError("Invalid file path")
    return full


def ingest_document(
    *,
    document_id: str,
    version: int,
    storage_path: str,
    mime_type: str,
    storage_dir: Path,
    embedder: Embedder,
    store: ChunkStore,
    reporter: StatusReporter,
    chunk_tokens: int = 500,
    overlap_tokens: int = 50,
) -> int:
    """Parse, chunk, embed and store one document version. Returns the chunk count.

    The old version stays searchable until the new one is stored: its chunks are
    only deleted after the API has been told the new version is READY.
    """
    try:
        sections = parse_file(resolve_inside(storage_dir, storage_path), mime_type)
        chunks = chunk_sections(sections, chunk_tokens, overlap_tokens)
        if not chunks:
            raise IngestError("No text found in the file")
        vectors = embedder.embed([c.content for c in chunks])
        store.replace_chunks(document_id, version, chunks, vectors)
    except IngestError as e:
        _fail(reporter, document_id, version, str(e))
        raise
    except Exception:
        # Details go to the log; users only see a generic reason.
        log.exception("Ingestion failed for %s v%s", document_id, version)
        _fail(reporter, document_id, version, "Processing failed. Please try again")
        raise

    reporter.report(document_id, version, "READY")
    store.delete_older_versions(document_id, version)
    log.info("Ingested %s v%s: %d chunks", document_id, version, len(chunks))
    return len(chunks)


def _fail(
    reporter: StatusReporter, document_id: str, version: int, reason: str
) -> None:
    try:
        reporter.report(document_id, version, "FAILED", reason)
    except Exception:
        log.exception("Could not report failure for %s v%s", document_id, version)
