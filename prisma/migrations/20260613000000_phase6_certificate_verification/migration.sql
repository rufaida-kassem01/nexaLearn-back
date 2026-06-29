-- Phase 6: Verifiable certificates.
-- Adds the public verification code, lazy pdf_url, and issuance-time name
-- snapshots. verification_code is backfilled + locked NOT NULL here (pure-SQL
-- safe). Snapshot columns stay NULLABLE — legacy rows are filled by the
-- backfill script (display-name fallback logic is application-level).

-- gen_random_bytes() lives in pgcrypto. UUIDs in this project are app-generated,
-- so the extension is not yet present — enable it (idempotent, safe).
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1) Add all new columns as NULLABLE first. ----------------------------------
ALTER TABLE "certificates"
  ADD COLUMN "verification_code" VARCHAR(64),
  ADD COLUMN "pdf_url"           TEXT,
  ADD COLUMN "student_name"      VARCHAR(200),
  ADD COLUMN "course_name"       VARCHAR(200),
  ADD COLUMN "instructor_name"   VARCHAR(200);

-- 2) Backfill verification_code (256-bit CSPRNG, hex → 64 chars).
--    Idempotent: WHERE NULL guard makes re-runs no-ops; gen_random_bytes is
--    volatile, so each row gets distinct randomness.
UPDATE "certificates"
   SET "verification_code" = encode(gen_random_bytes(32), 'hex')
 WHERE "verification_code" IS NULL;

-- 3) Lock verification_code NOT NULL after the backfill. ----------------------
ALTER TABLE "certificates"
  ALTER COLUMN "verification_code" SET NOT NULL;

-- 4) Unique index on verification_code (name matches the schema @unique map). -
CREATE UNIQUE INDEX "certificates_verification_code_idx"
  ON "certificates"("verification_code");

-- 5) Owner-lookup index (matches @@index([userId])). -------------------------
CREATE INDEX "certificates_user_id_idx"
  ON "certificates"("user_id");
