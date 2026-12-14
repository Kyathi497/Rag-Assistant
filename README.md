# RAG Assistant

A chat assistant that answers questions from your organization's documents. Users upload files (PDF, DOCX), the system splits them into chunks and stores their embeddings in Postgres (pgvector), and answers come back with citations to the source pages.

Each document has an access level, so users only get answers from documents they're allowed to see.

> **Status:** early development. Auth, document upload, the ingestion pipeline (parse, chunk, embed, store), hybrid search, chat with citations and conversation history and the web UI (login, chat, documents) are built.

## Features (planned)

- **Document upload** with versioning. A new upload creates a new version, and search keeps using the last indexed version until the new one is ready.
- **Ingestion pipeline**: parse, chunk, embed, and store in pgvector, run as background jobs.
- **Hybrid search**: vector similarity (pgvector) combined with full-text search (Postgres `tsvector`).
- **Chat with citations**: answers link back to the document, page and heading they came from.
- **Access control**:
  - User roles: `ADMIN`, `EDITOR`, `VIEWER`
  - Document visibility: `PUBLIC`, `DEPARTMENT` or `RESTRICTED` (only users given explicit access)
- **Conversation history** for each user.

## Architecture

```
┌──────────────┐      ┌──────────────────┐      ┌────────────────────┐
│  apps/web    │ ───▶ │  apps/api        │ ───▶ │  services/ai       │
│  Next.js     │      │  NestJS          │ ◀─── │  FastAPI + Celery  │
│  :3000       │      │  :4000           │      │  :8000             │
└──────────────┘      └────────┬─────────┘      └─────────┬──────────┘
                               │                          │
                               ▼                          ▼
                      ┌──────────────────────────────────────────┐
                      │  Postgres 16 + pgvector  :5432           │
                      │  Redis 7 (job queue)     :6379           │
                      └──────────────────────────────────────────┘
```

| Part | What it does |
| --- | --- |
| `apps/web` | Frontend: login, document management and chat UI. |
| `apps/api` | Main backend: auth (JWT), users, departments, document uploads, access checks and conversations. Owns the database schema through Prisma. |
| `services/ai` | AI service: parses files, chunks and embeds them, and runs retrieval and answer generation. Writes the `Chunk` rows. Calls back to the API on its `/internal` routes. |
| Postgres | All app data, plus chunk embeddings (`vector(384)`) and full-text index (`tsvector`). |
| Redis | Queue for background ingestion jobs (Celery). |

The API and the AI service authenticate to each other with a shared `INTERNAL_TOKEN`.

## Tech stack

| Area | Tools |
| --- | --- |
| Frontend | Next.js 16, React 19, Tailwind CSS 4, TypeScript |
| Backend API | NestJS 12, Prisma 7, Passport + JWT, bcrypt |
| AI service | Python 3.12, FastAPI, Celery, LangChain (xAI chat client), fastembed, tiktoken, PyMuPDF, pypdf, python-docx |
| Models | `BAAI/bge-small-en-v1.5` (embeddings, run locally), xAI Grok (chat, through xAI's OpenAI-compatible API) |
| Data | PostgreSQL 16 + pgvector, Redis 7 |
| Tooling | pnpm, uv, Docker Compose, Jest, oxlint, Prettier, pytest, Ruff |

## Project structure

```
rag-assistant/
├── apps/
│   ├── api/                 # NestJS backend
│   │   ├── prisma/          # schema.prisma and migrations
│   │   ├── src/
│   │   └── prisma.config.ts
│   └── web/                 # Next.js frontend
├── services/
│   └── ai/                  # FastAPI + Celery AI service
│       └── app/
│           ├── api/         # HTTP routes
│           ├── ingestion/   # parsing, chunking, embedding
│           ├── retrieval/   # vector + full-text search
│           └── rag/         # prompt building and answer generation
├── storage/                 # uploaded files (git-ignored)
└── docker-compose.yaml      # Postgres + Redis
```

## Getting started

### Prerequisites

- Node.js 20+ and [pnpm](https://pnpm.io)
- Python 3.12 and [uv](https://docs.astral.sh/uv/)
- Docker Desktop
- An xAI API key (chat). Embeddings run locally; the model (~130 MB) downloads on first use

### 1. Start Postgres and Redis

```bash
docker compose up -d
```

This starts Postgres with pgvector on port `5432` (user `rag`, password `rag`, database `ragdb`) and Redis on port `6379`.

### 2. Set up environment variables

Copy the example files and fill in the empty values:

```bash
cp apps/api/.env.example apps/api/.env
cp services/ai/.env.example services/ai/.env
```

Use the same `INTERNAL_TOKEN` in both files. Never commit `.env` files.

### 3. Run the API

```bash
cd apps/api
pnpm install
npx prisma migrate dev    # creates the tables and the pgvector extension
pnpm start:dev            # http://localhost:4000
```

### 4. Run the AI service

```bash
cd services/ai
uv sync
uv run uvicorn app.main:app --reload --port 8000    # http://localhost:8000/health
```

In a second terminal, start the worker that processes uploads (on Windows keep `--pool=solo`):

```bash
cd services/ai
uv run celery -A app.worker.celery_app worker --loglevel=info --pool=solo
```

### 5. Run the web app

```bash
cd apps/web
pnpm install
pnpm dev                  # http://localhost:3000
```

## Environment variables

### `apps/api/.env`

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `JWT_SECRET` | Secret used to sign login tokens |
| `INTERNAL_TOKEN` | Shared secret for API ↔ AI service calls |
| `AI_SERVICE_URL` | AI service address, e.g. `http://localhost:8000` |
| `STORAGE_DIR` | Folder for uploaded files |
| `WEB_ORIGIN` | Frontend address allowed by CORS, e.g. `http://localhost:3000` |
| `OBSERVE_APP_KEY`, `OBSERVE_APP_SECRET` | NestJS Observe keys (optional, for tracing) |

### `services/ai/.env`

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `REDIS_URL` | Redis address for Celery |
| `EMBED_MODEL` | Local embedding model, default `BAAI/bge-small-en-v1.5` (384 dimensions) |
| `XAI_API_KEY` | xAI API key, used for chat |
| `XAI_CHAT_MODEL` | Grok model name, e.g. `grok-4`. Check the xAI console for the models your key can use |
| `XAI_BASE_URL` | xAI endpoint, default `https://api.x.ai/v1` |
| `INTERNAL_TOKEN` | Must match the API's value |
| `NEST_INTERNAL_URL` | API internal routes, e.g. `http://localhost:4000/internal` |
| `STORAGE_DIR` | Same uploads folder the API uses |

## Data model

Defined in [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma).

| Model | Purpose |
| --- | --- |
| `Department` | Groups users and documents |
| `User` | Login account with a role and an optional department |
| `Document` | Uploaded file with status (`UPLOADED`, `PROCESSING`, `READY`, `FAILED`), version and visibility |
| `DocumentAccess` | Gives specific users access to `RESTRICTED` documents |
| `Chunk` | A piece of a document with its embedding and full-text vector. Written by the AI service |
| `Conversation` | A user's chat session |
| `Message` | A user or assistant message, with citations stored as JSON |

After changing the schema, create a migration:

```bash
cd apps/api
npx prisma migrate dev --name <change-name>
```

## Scripts

| Where | Command | What it does |
| --- | --- | --- |
| `apps/api` | `pnpm start:dev` | Run the API in watch mode |
| `apps/api` | `pnpm test` / `pnpm test:e2e` | Unit / end-to-end tests |
| `apps/api` | `pnpm lint` | Lint with oxlint |
| `apps/web` | `pnpm dev` | Run the frontend |
| `apps/web` | `pnpm build` | Production build |
| `services/ai` | `uv run pytest` | Run tests |
| `services/ai` | `uv run ruff check .` | Lint |
