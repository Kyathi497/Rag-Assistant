from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from services/ai/.env or the environment."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    redis_url: str = "redis://localhost:6379/0"
    openai_api_key: str = ""
    openai_embed_model: str = "text-embedding-3-small"
    internal_token: str
    nest_internal_url: str = "http://localhost:4000/internal"
    storage_dir: Path = Path("../../storage")

    # Chunking: sizes are in tokens.
    chunk_tokens: int = 500
    chunk_overlap_tokens: int = 50
    embed_batch_size: int = 100


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
