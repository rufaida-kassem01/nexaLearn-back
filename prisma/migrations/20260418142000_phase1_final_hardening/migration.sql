-- Soft delete flags for aggregate internals
ALTER TABLE "modules"
ADD COLUMN "isDeleted" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "lessons"
ADD COLUMN "isDeleted" BOOLEAN NOT NULL DEFAULT false;

-- Transactional outbox
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');

CREATE TABLE "outbox_events" (
  "id" TEXT NOT NULL,
  "event_name" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
  "retries" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processed_at" TIMESTAMP(3),
  CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "outbox_events_status_created_at_idx"
ON "outbox_events"("status", "created_at");

-- Persistent idempotency store
CREATE TABLE "idempotency_records" (
  "key" TEXT NOT NULL,
  "response" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "idempotency_records_expires_at_idx"
ON "idempotency_records"("expires_at");
