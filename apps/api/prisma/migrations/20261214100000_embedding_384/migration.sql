-- Switch embeddings from OpenAI (1536 dims) to BAAI/bge-small-en-v1.5 (384 dims).
-- Vectors from different models cannot be compared, so existing ones are cleared
-- and every document must be re-indexed.
DROP INDEX IF EXISTS "chunk_embedding_hnsw";
UPDATE "Chunk" SET "embedding" = NULL;
ALTER TABLE "Chunk" ALTER COLUMN "embedding" TYPE vector(384);
CREATE INDEX "chunk_embedding_hnsw" ON "Chunk"
  USING hnsw ("embedding" vector_cosine_ops);

-- Nothing is searchable until it is embedded again.
UPDATE "Document" SET "indexedVersion" = NULL, "status" = 'UPLOADED'
  WHERE "status" IN ('READY', 'PROCESSING', 'FAILED');
