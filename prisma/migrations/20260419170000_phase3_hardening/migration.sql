-- Add course completion emission guard
ALTER TABLE "course_progress_views"
ADD COLUMN "course_completed_emitted" BOOLEAN NOT NULL DEFAULT false;

-- Harden lesson analytics aggregation fields
ALTER TABLE "lesson_analytics"
ADD COLUMN "starts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "total_watch_time" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN "total_progress_events" INTEGER NOT NULL DEFAULT 0;

-- Rename streak field to timestamp
ALTER TABLE "user_streaks"
RENAME COLUMN "last_active_date" TO "last_active_at";

-- Projection idempotency ledger (per handler+event)
CREATE TABLE "projection_event_ledger" (
  "id" TEXT NOT NULL,
  "event_id" TEXT NOT NULL,
  "handler_name" TEXT NOT NULL,
  "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "projection_event_ledger_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "projection_event_ledger_event_id_handler_name_key"
  ON "projection_event_ledger"("event_id", "handler_name");
CREATE INDEX "projection_event_ledger_event_id_idx"
  ON "projection_event_ledger"("event_id");

-- Analytics per-user delta state
CREATE TABLE "lesson_analytics_user_states" (
  "user_id" TEXT NOT NULL,
  "lesson_id" BIGINT NOT NULL,
  "last_watched_seconds_applied" INTEGER NOT NULL DEFAULT 0,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "lesson_analytics_user_states_pkey" PRIMARY KEY ("user_id","lesson_id")
);
CREATE INDEX "lesson_analytics_user_states_lesson_id_idx"
  ON "lesson_analytics_user_states"("lesson_id");

-- First view marker (emit LessonViewedEvent once)
CREATE TABLE "lesson_views" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "lesson_id" BIGINT NOT NULL,
  "viewed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "lesson_views_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "lesson_views_user_id_lesson_id_key" ON "lesson_views"("user_id","lesson_id");
CREATE INDEX "lesson_views_lesson_id_idx" ON "lesson_views"("lesson_id");
CREATE INDEX "lesson_views_user_id_idx" ON "lesson_views"("user_id");

