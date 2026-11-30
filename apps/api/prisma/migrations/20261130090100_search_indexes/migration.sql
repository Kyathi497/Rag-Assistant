-- full-text search column, kept in sync by Postgres
ALTER TABLE "Chunk" DROP COLUMN IF EXISTS "tsv";
ALTER TABLE "Chunk" ADD COLUMN "tsv" tsvector
  GENERATED ALWAYS AS (to_tsvector('english', coalesce("content", ''))) STORED;
CREATE INDEX "chunk_tsv_idx" ON "Chunk" USING gin ("tsv");

-- vector index for fast cosine search
CREATE INDEX "chunk_embedding_hnsw" ON "Chunk"
  USING hnsw ("embedding" vector_cosine_ops);
