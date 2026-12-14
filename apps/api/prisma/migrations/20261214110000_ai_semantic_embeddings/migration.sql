BEGIN;

ALTER TABLE "startups"
    ADD COLUMN "embedding" vector(384),
    ADD COLUMN "embedding_model" VARCHAR(255),
    ADD COLUMN "embedding_source_hash" VARCHAR(64),
    ADD COLUMN "embedded_at" TIMESTAMP(3);

ALTER TABLE "problems"
    ADD COLUMN "embedding_model" VARCHAR(255),
    ADD COLUMN "embedding_source_hash" VARCHAR(64),
    ADD COLUMN "embedded_at" TIMESTAMP(3);

ALTER TABLE "proposals"
    ADD COLUMN "embedding_model" VARCHAR(255),
    ADD COLUMN "embedding_source_hash" VARCHAR(64),
    ADD COLUMN "embedded_at" TIMESTAMP(3);

COMMIT;
