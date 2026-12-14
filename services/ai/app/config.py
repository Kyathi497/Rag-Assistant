from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Read from services/ai/.env or the environment."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str
    redis_url: str = "redis://localhost:6379/0"
    # Local embedding model. The vector(384) column in the database matches it.
    embed_model: str = "BAAI/bge-small-en-v1.5"

    # Chat runs on xAI (Grok). Its API follows the OpenAI format.
    xai_api_key: str = ""
    xai_base_url: str = "https://api.x.ai/v1"
    xai_chat_model: str = "grok-4"
    internal_token: str
    nest_internal_url: str = "http://localhost:4000/internal"
    storage_dir: Path = Path("../../storage")

    # Chunking: sizes are in tokens.
    chunk_tokens: int = 350
    chunk_overlap_tokens: int = 50
    embed_batch_size: int = 100

    # Search: how many candidates each search returns before they are merged.
    search_candidates: int = 20
    rrf_k: int = 60


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
