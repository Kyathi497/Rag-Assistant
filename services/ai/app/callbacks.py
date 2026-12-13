from typing import Protocol

import httpx

from app.config import Settings


class StatusReporter(Protocol):
    def report(
        self, document_id: str, version: int, status: str, error: str | None = None
    ) -> None: ...


class ApiStatusReporter:
    """Tells the NestJS API how a document is doing (PATCH /internal/documents/:id/status)."""

    def __init__(self, settings: Settings) -> None:
        self._base = settings.nest_internal_url.rstrip("/")
        self._token = settings.internal_token

    def report(
        self, document_id: str, version: int, status: str, error: str | None = None
    ) -> None:
        body: dict[str, object] = {"version": version, "status": status}
        if error:
            body["error"] = error[:1000]
        resp = httpx.patch(
            f"{self._base}/documents/{document_id}/status",
            json=body,
            headers={"x-internal-token": self._token},
            timeout=10,
        )
        resp.raise_for_status()
