from celery import Celery

from app.callbacks import ApiStatusReporter
from app.config import get_settings
from app.ingestion.embed import OpenAIEmbedder
from app.ingestion.errors import IngestError
from app.ingestion.pipeline import ingest_document
from app.ingestion.store import PostgresChunkStore

settings = get_settings()
celery_app = Celery("ai", broker=settings.redis_url, backend=settings.redis_url)
celery_app.conf.task_acks_late = True
celery_app.conf.worker_prefetch_multiplier = 1


@celery_app.task(name="ingest_document", bind=True, max_retries=0)
def ingest_task(
    self, document_id: str, version: int, storage_path: str, mime_type: str
) -> int | None:
    """Failures are already reported to the API by the pipeline, so Celery does
    not retry. A user can retry from the API (POST /documents/:id/reindex)."""
    try:
        return ingest_document(
            document_id=document_id,
            version=version,
            storage_path=storage_path,
            mime_type=mime_type,
            storage_dir=settings.storage_dir,
            embedder=OpenAIEmbedder(settings),
            store=PostgresChunkStore(settings.database_url),
            reporter=ApiStatusReporter(settings),
            chunk_tokens=settings.chunk_tokens,
            overlap_tokens=settings.chunk_overlap_tokens,
        )
    except IngestError:
        return None  # bad file: nothing to retry, already reported
