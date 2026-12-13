import os

# Settings need these before any app module reads them.
os.environ.setdefault("DATABASE_URL", "postgresql://rag:rag@localhost:5432/ragdb")
os.environ.setdefault("INTERNAL_TOKEN", "test-token")
