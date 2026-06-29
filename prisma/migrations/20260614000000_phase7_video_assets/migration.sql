-- Phase 7: Media context — video assets + lesson association.

-- 1) Enums --------------------------------------------------------------------
CREATE TYPE "VideoAssetStatus" AS ENUM (
  'AWAITING_UPLOAD', 'UPLOADED', 'TRANSCODING', 'READY', 'FAILED'
);
CREATE TYPE "VideoProvider" AS ENUM ('mux', 'cloudflare');

-- 2) video_assets table -------------------------------------------------------
-- instructor_id / course_id / lesson_id are cross-context VALUE references
-- (no FK). lesson_id unique => at most one video per lesson.
CREATE TABLE "video_assets" (
  "id"              TEXT             NOT NULL,
  "instructor_id"   BIGINT           NOT NULL,
  "course_id"       BIGINT           NOT NULL,
  "lesson_id"       BIGINT,
  "status"          "VideoAssetStatus" NOT NULL DEFAULT 'AWAITING_UPLOAD',
  "provider"        "VideoProvider"  NOT NULL DEFAULT 'mux',
  "upload_id"       TEXT,
  "asset_id"        TEXT,
  "playback_id"     TEXT,
  "duration_secs"   INTEGER,
  "thumbnail_url"   TEXT,
  "file_size_bytes" BIGINT,
  "failure_reason"  TEXT,
  "created_at"      TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"      TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "video_assets_pkey" PRIMARY KEY ("id")
);

-- 3) Lesson value reference to a video asset (uuid). Nullable; no FK. ---------
ALTER TABLE "lessons" ADD COLUMN "video_asset_id" TEXT;

-- 4) Uniqueness: one video per lesson; idempotent webhook lookups by Mux ids. -
-- A unique index on a NULLABLE column allows unlimited NULLs in Postgres, so
-- this already behaves as "unique WHERE NOT NULL".
CREATE UNIQUE INDEX "video_assets_lesson_id_key" ON "video_assets"("lesson_id");
CREATE UNIQUE INDEX "video_assets_upload_id_key" ON "video_assets"("upload_id");
CREATE UNIQUE INDEX "video_assets_asset_id_key"  ON "video_assets"("asset_id");

-- 5) Standard indexes ---------------------------------------------------------
CREATE INDEX "video_assets_instructor_id_idx"     ON "video_assets"("instructor_id");
CREATE INDEX "video_assets_course_id_idx"         ON "video_assets"("course_id");
CREATE INDEX "video_assets_status_idx"            ON "video_assets"("status");
-- Timeout job: WHERE status = 'AWAITING_UPLOAD' AND created_at < now()-2h.
CREATE INDEX "video_assets_status_created_at_idx" ON "video_assets"("status", "created_at");
