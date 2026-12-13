-- Prevent foreign key actions from modifying hashed audit actor IDs.

BEGIN;

ALTER TABLE "audit_logs"
DROP CONSTRAINT "audit_logs_actor_id_fkey";

ALTER TABLE "audit_logs"
ADD CONSTRAINT "audit_logs_actor_id_fkey"
FOREIGN KEY ("actor_id")
REFERENCES "users"("id")
ON DELETE RESTRICT
ON UPDATE RESTRICT;

COMMIT;
