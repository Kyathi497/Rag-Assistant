from fastapi import FastAPI

from app.api.chat import router as chat_router
from app.api.ingest import router as ingest_router
from app.api.search import router as search_router

app = FastAPI(title="RAG AI Service")
app.include_router(chat_router)
app.include_router(ingest_router)
app.include_router(search_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
