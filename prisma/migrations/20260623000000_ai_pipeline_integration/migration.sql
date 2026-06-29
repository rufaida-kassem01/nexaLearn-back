-- AI Pipeline integration (Phase 10).
-- Fully additive & backward-compatible: only new enums, new columns (nullable or
-- with defaults), and two new tables. No existing column is altered or dropped.
-- See docs/integration/AI_PIPELINE_INTEGRATION.md.

-- CreateEnum
CREATE TYPE "Mp4RenditionStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "GenerationJobStatus" AS ENUM ('QUEUED', 'PROCESSING', 'READY_FOR_REVIEW', 'FAILED');

-- CreateEnum
CREATE TYPE "TranscriptStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "QuizStatus" AS ENUM ('DRAFT', 'PROCESSING', 'READY_FOR_REVIEW', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "QuestionSource" AS ENUM ('AI_GENERATED', 'INSTRUCTOR');

-- AlterTable
ALTER TABLE "video_assets" ADD COLUMN     "mp4_rendition_status" "Mp4RenditionStatus",
ADD COLUMN     "mp4_rendition_url" TEXT;

-- AlterTable
ALTER TABLE "quizzes" ADD COLUMN     "status" "QuizStatus" NOT NULL DEFAULT 'DRAFT';

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "justification" TEXT,
ADD COLUMN     "source" "QuestionSource" NOT NULL DEFAULT 'INSTRUCTOR';

-- CreateTable
CREATE TABLE "generation_jobs" (
    "id" TEXT NOT NULL,
    "lesson_id" BIGINT NOT NULL,
    "video_asset_id" TEXT NOT NULL,
    "status" "GenerationJobStatus" NOT NULL DEFAULT 'QUEUED',
    "external_job_id" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "generation_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transcripts" (
    "id" TEXT NOT NULL,
    "lesson_id" BIGINT NOT NULL,
    "status" "TranscriptStatus" NOT NULL DEFAULT 'PENDING',
    "language" VARCHAR(16) NOT NULL,
    "full_text" TEXT NOT NULL,
    "segments" JSONB NOT NULL,
    "vtt_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transcripts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "generation_jobs_external_job_id_key" ON "generation_jobs"("external_job_id");

-- CreateIndex
CREATE INDEX "generation_jobs_lesson_id_idx" ON "generation_jobs"("lesson_id");

-- CreateIndex
CREATE INDEX "generation_jobs_status_idx" ON "generation_jobs"("status");

-- CreateIndex
CREATE INDEX "generation_jobs_status_created_at_idx" ON "generation_jobs"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "transcripts_lesson_id_key" ON "transcripts"("lesson_id");

-- CreateIndex
CREATE INDEX "quizzes_status_idx" ON "quizzes"("status");
