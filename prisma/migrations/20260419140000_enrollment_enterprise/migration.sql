-- EnrollmentStatus: add PENDING (one-time migration)
ALTER TYPE "EnrollmentStatus" ADD VALUE 'PENDING';

-- activatedAt on enrollments
ALTER TABLE "enrollments" ADD COLUMN IF NOT EXISTS "activated_at" TIMESTAMP(3);

UPDATE "enrollments" SET "activated_at" = "created_at" WHERE "status" = 'ACTIVE' AND "activated_at" IS NULL;

-- Enrollment audit trail
CREATE TABLE IF NOT EXISTS "enrollment_audit_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "course_id" BIGINT NOT NULL,
    "enrollment_id" TEXT,
    "action" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "enrollment_audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "enrollment_audit_logs_user_id_course_id_idx" ON "enrollment_audit_logs"("user_id", "course_id");
CREATE INDEX IF NOT EXISTS "enrollment_audit_logs_created_at_idx" ON "enrollment_audit_logs"("created_at");

-- Idempotency for enrollment commands (fingerprinted)
CREATE TABLE IF NOT EXISTS "enrollment_command_idempotency" (
    "key" TEXT NOT NULL,
    "request_fingerprint" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "enrollment_command_idempotency_pkey" PRIMARY KEY ("key")
);
CREATE INDEX IF NOT EXISTS "enrollment_command_idempotency_expires_at_idx" ON "enrollment_command_idempotency"("expires_at");

-- Progress read model
CREATE TABLE IF NOT EXISTS "course_progress_snapshots" (
    "user_id" TEXT NOT NULL,
    "course_id" BIGINT NOT NULL,
    "completed_lesson_count" INTEGER NOT NULL DEFAULT 0,
    "last_activity_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "course_progress_snapshots_pkey" PRIMARY KEY ("user_id","course_id")
);
CREATE INDEX IF NOT EXISTS "course_progress_snapshots_course_id_idx" ON "course_progress_snapshots"("course_id");
