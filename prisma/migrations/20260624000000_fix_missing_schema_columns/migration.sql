-- Add missing columns to payment_intents
ALTER TABLE "payment_intents" ADD COLUMN IF NOT EXISTS "expires_at" TIMESTAMP(3) NOT NULL DEFAULT NOW();
ALTER TABLE "payment_intents" ADD COLUMN IF NOT EXISTS "paid_at" TIMESTAMP(3);
ALTER TABLE "payment_intents" ADD COLUMN IF NOT EXISTS "failed_at" TIMESTAMP(3);
ALTER TABLE "payment_intents" ADD COLUMN IF NOT EXISTS "refunded_at" TIMESTAMP(3);

-- Create missing indexes
CREATE INDEX IF NOT EXISTS "payment_intents_status_expires_at_idx" ON "payment_intents"("status", "expires_at");
CREATE INDEX IF NOT EXISTS "payment_intents_created_at_idx" ON "payment_intents"("created_at");

-- Add instructor_application_status enum if missing
DO $$ BEGIN
  CREATE TYPE "InstructorApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Create instructor_applications table
CREATE TABLE IF NOT EXISTS "instructor_applications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "status" "InstructorApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "reviewed_by" TEXT,
    "rejection_reason" TEXT,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "instructor_applications_pkey" PRIMARY KEY ("id")
);

-- Create instructor_profiles table
CREATE TABLE IF NOT EXISTS "instructor_profiles" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "display_name" VARCHAR(100),
    "bio" TEXT,
    "avatar_url" TEXT,
    "website_url" TEXT,
    "linkedin_url" TEXT,
    "is_public" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "instructor_profiles_pkey" PRIMARY KEY ("id")
);

-- Create indexes for instructor tables
CREATE INDEX IF NOT EXISTS "instructor_applications_user_id_idx" ON "instructor_applications"("user_id");
CREATE INDEX IF NOT EXISTS "instructor_applications_status_idx" ON "instructor_applications"("status");
CREATE UNIQUE INDEX IF NOT EXISTS "instructor_profiles_user_id_key" ON "instructor_profiles"("user_id");

-- Add foreign keys
ALTER TABLE "instructor_applications" ADD CONSTRAINT "instructor_applications_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "instructor_profiles" ADD CONSTRAINT "instructor_profiles_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Add missing index on enrollments
CREATE INDEX IF NOT EXISTS "enrollments_status_idx" ON "enrollments"("status");

-- Add unique constraint on transactions
CREATE UNIQUE INDEX IF NOT EXISTS "transactions_provider_ref_type_key" ON "transactions"("provider_ref", "type");
