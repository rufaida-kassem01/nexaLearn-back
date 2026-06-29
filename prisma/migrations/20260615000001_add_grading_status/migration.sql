-- Add SHORT_ANSWER to QuestionType enum
ALTER TYPE "QuestionType" ADD VALUE IF NOT EXISTS 'SHORT_ANSWER';

-- Create GradingStatus enum
DO $$ BEGIN
  CREATE TYPE "GradingStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Add grading_status column to attempt_answers
ALTER TABLE "attempt_answers"
  ADD COLUMN IF NOT EXISTS "grading_status" "GradingStatus" NOT NULL DEFAULT 'COMPLETED';
