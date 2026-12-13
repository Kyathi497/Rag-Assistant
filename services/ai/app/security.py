import hmac
from typing import Annotated

from fastapi import Depends, Header, HTTPException, status

from app.config import Settings, get_settings


def require_internal_token(
    settings: Annotated[Settings, Depends(get_settings)],
    x_internal_token: Annotated[str | None, Header()] = None,
) -> None:
    """Only the NestJS API may call this service. It sends INTERNAL_TOKEN."""
    expected = settings.internal_token.encode()
    given = (x_internal_token or "").encode()
    if not expected or not hmac.compare_digest(given, expected):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid internal token")
