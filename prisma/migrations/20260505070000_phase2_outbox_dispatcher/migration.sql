-- Phase 2: transactional outbox dispatcher hardening

ALTER TYPE "OutboxStatus" ADD VALUE IF NOT EXISTS 'PROCESSING';

ALTER TABLE "outbox_events"
ADD COLUMN IF NOT EXISTS "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DROP INDEX IF EXISTS "outbox_events_status_created_at_idx";
CREATE INDEX IF NOT EXISTS "outbox_events_status_available_at_idx"
ON "outbox_events"("status", "available_at");

CREATE TABLE IF NOT EXISTS "processed_events" (
  "id" TEXT NOT NULL,
  "event_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "processed_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "processed_events_event_id_key"
ON "processed_events"("event_id");
