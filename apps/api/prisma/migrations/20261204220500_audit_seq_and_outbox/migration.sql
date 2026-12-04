-- CreateEnum
CREATE TYPE "AuditAnchorStatus" AS ENUM ('PENDING', 'ANCHORED', 'CONFLICT', 'FAILED_PERMANENT');

-- 1. Add monotonic sequence column to audit_logs and backfill in current chain order (created_at ASC, id ASC)
-- Note: Existing row hashes are intentionally NOT altered.
ALTER TABLE "audit_logs" ADD COLUMN "seq" BIGINT;

WITH ordered AS (
  SELECT "id", ROW_NUMBER() OVER (ORDER BY "created_at" ASC, "id" ASC) AS rn
  FROM "audit_logs"
)
UPDATE "audit_logs" a
SET "seq" = o.rn
FROM ordered o
WHERE a."id" = o."id";

ALTER TABLE "audit_logs" ALTER COLUMN "seq" SET NOT NULL;
CREATE UNIQUE INDEX "audit_logs_seq_key" ON "audit_logs"("seq");

-- 2. Create transactional outbox table for external MinIO/S3 anchoring
CREATE TABLE "audit_anchor_outbox" (
    "id" UUID NOT NULL,
    "audit_log_id" UUID NOT NULL,
    "seq" BIGINT NOT NULL,
    "hash" VARCHAR(64) NOT NULL,
    "prev_hash" VARCHAR(64) NOT NULL,
    "status" "AuditAnchorStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "anchored_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_anchor_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "audit_anchor_outbox_audit_log_id_key" ON "audit_anchor_outbox"("audit_log_id");
CREATE UNIQUE INDEX "audit_anchor_outbox_seq_key" ON "audit_anchor_outbox"("seq");
CREATE INDEX "audit_anchor_outbox_status_next_attempt_at_idx" ON "audit_anchor_outbox"("status", "next_attempt_at");

ALTER TABLE "audit_anchor_outbox"
ADD CONSTRAINT "audit_anchor_outbox_audit_log_id_fkey"
FOREIGN KEY ("audit_log_id") REFERENCES "audit_logs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. Backfill PENDING outbox entries for any existing audit_logs rows
INSERT INTO "audit_anchor_outbox" ("id", "audit_log_id", "seq", "hash", "prev_hash", "status", "attempts", "next_attempt_at", "created_at")
SELECT gen_random_uuid(), "id", "seq", "hash", "prev_hash", 'PENDING'::"AuditAnchorStatus", 0, NOW(), "created_at"
FROM "audit_logs"
ORDER BY "seq" ASC;

-- 4. Restrict startexel_app privileges on audit_anchor_outbox: no DELETE, and UPDATE only on retry/status columns
REVOKE UPDATE, DELETE ON TABLE "audit_anchor_outbox" FROM startexel_app;
REVOKE UPDATE, DELETE ON TABLE "audit_anchor_outbox" FROM PUBLIC;
GRANT SELECT, INSERT ON TABLE "audit_anchor_outbox" TO startexel_app;
GRANT UPDATE ("status", "attempts", "next_attempt_at", "last_error", "anchored_at") ON TABLE "audit_anchor_outbox" TO startexel_app;
