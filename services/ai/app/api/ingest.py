from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.security import require_internal_token

router = APIRouter(dependencies=[Depends(require_internal_token)])


class IngestRequest(BaseModel):
    document_id: str
    version: Annotated[int, Field(ge=1)]
    storage_path: str
    mime_type: str


@router.post("/ingest", status_code=status.HTTP_202_ACCEPTED)
def ingest(req: IngestRequest) -> dict[str, str]:
    """Queues the job and returns at once; progress comes back via the API callback."""
    # Imported here so the web process starts without connecting to Redis.
    from app.worker import ingest_task

    ingest_task.delay(req.document_id, req.version, req.storage_path, req.mime_type)
    return {"status": "queued"}
