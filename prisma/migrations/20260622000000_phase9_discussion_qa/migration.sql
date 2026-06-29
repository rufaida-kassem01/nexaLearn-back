-- Phase 9: Discussion & Q&A.
-- lesson_id / course_id are by-value references (no FK) to avoid cross-context coupling.
-- author_id / pinned_by_user_id DO FK to users (matches reviews convention).
-- NOTE: hard-deleting a user cascades posts/upvotes; denormalized counters may drift.
--       Reconciliation is a separate periodic job (out of scope for this migration).

-- Enums ----------------------------------------------------------------------
CREATE TYPE "NotificationType" AS ENUM ('QUESTION_ASKED', 'QUESTION_ANSWERED');

-- discussion_threads ---------------------------------------------------------
CREATE TABLE "discussion_threads" (
  "id"                 TEXT NOT NULL,
  "lesson_id"          BIGINT NOT NULL,
  "course_id"          BIGINT NOT NULL,
  "author_id"          TEXT NOT NULL,
  "title"              VARCHAR(300) NOT NULL,
  "body"               TEXT NOT NULL,
  "is_resolved"        BOOLEAN NOT NULL DEFAULT false,
  "is_pinned"          BOOLEAN NOT NULL DEFAULT false,
  "pinned_by_user_id"  TEXT,
  "is_hidden"          BOOLEAN NOT NULL DEFAULT false,
  "upvote_count"       INTEGER NOT NULL DEFAULT 0,
  "post_count"         INTEGER NOT NULL DEFAULT 0,
  "version"            INTEGER NOT NULL DEFAULT 0,
  "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "discussion_threads_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "discussion_threads_author_id_fkey"
    FOREIGN KEY ("author_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "discussion_threads_pinned_by_user_id_fkey"
    FOREIGN KEY ("pinned_by_user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "discussion_threads_lesson_id_is_resolved_is_pinned_idx"
  ON "discussion_threads"("lesson_id", "is_resolved", "is_pinned");
CREATE INDEX "discussion_threads_course_id_idx"
  ON "discussion_threads"("course_id");
CREATE INDEX "discussion_threads_author_id_idx"
  ON "discussion_threads"("author_id");
CREATE INDEX "discussion_threads_lesson_id_created_at_idx"
  ON "discussion_threads"("lesson_id", "created_at" DESC);
CREATE INDEX "discussion_threads_course_id_is_resolved_created_at_idx"
  ON "discussion_threads"("course_id", "is_resolved", "created_at");

-- Hot path: visible + unresolved questions for a lesson, newest first.
CREATE INDEX "discussion_threads_open_visible_idx"
  ON "discussion_threads"("lesson_id", "created_at" DESC)
  WHERE "is_hidden" = false AND "is_resolved" = false;

-- Fast pin-count for the "max 3 pinned per lesson" app-layer guard.
CREATE INDEX "discussion_threads_pinned_idx"
  ON "discussion_threads"("lesson_id")
  WHERE "is_pinned" = true;

-- discussion_posts -----------------------------------------------------------
CREATE TABLE "discussion_posts" (
  "id"                  TEXT NOT NULL,
  "thread_id"           TEXT NOT NULL,
  "author_id"           TEXT NOT NULL,
  "body"                TEXT NOT NULL,
  "is_instructor_post"  BOOLEAN NOT NULL DEFAULT false,
  "is_accepted"         BOOLEAN NOT NULL DEFAULT false,
  "is_hidden"           BOOLEAN NOT NULL DEFAULT false,
  "upvote_count"        INTEGER NOT NULL DEFAULT 0,
  "created_at"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "discussion_posts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "discussion_posts_thread_id_fkey"
    FOREIGN KEY ("thread_id") REFERENCES "discussion_threads"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "discussion_posts_author_id_fkey"
    FOREIGN KEY ("author_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "discussion_posts_thread_id_created_at_idx"
  ON "discussion_posts"("thread_id", "created_at");
CREATE INDEX "discussion_posts_author_id_idx"
  ON "discussion_posts"("author_id");

-- Enforces the "only one accepted post per thread" aggregate invariant.
CREATE UNIQUE INDEX "discussion_posts_one_accepted_per_thread_idx"
  ON "discussion_posts"("thread_id")
  WHERE "is_accepted" = true;

-- discussion_thread_upvotes --------------------------------------------------
CREATE TABLE "discussion_thread_upvotes" (
  "user_id"    TEXT NOT NULL,
  "thread_id"  TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "discussion_thread_upvotes_pkey" PRIMARY KEY ("user_id", "thread_id"),
  CONSTRAINT "discussion_thread_upvotes_thread_id_fkey"
    FOREIGN KEY ("thread_id") REFERENCES "discussion_threads"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "discussion_thread_upvotes_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "discussion_thread_upvotes_thread_id_idx"
  ON "discussion_thread_upvotes"("thread_id");

-- discussion_post_upvotes ----------------------------------------------------
CREATE TABLE "discussion_post_upvotes" (
  "user_id"    TEXT NOT NULL,
  "post_id"    TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "discussion_post_upvotes_pkey" PRIMARY KEY ("user_id", "post_id"),
  CONSTRAINT "discussion_post_upvotes_post_id_fkey"
    FOREIGN KEY ("post_id") REFERENCES "discussion_posts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "discussion_post_upvotes_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "discussion_post_upvotes_post_id_idx"
  ON "discussion_post_upvotes"("post_id");

-- notifications (in-app feed, introduced in Phase 9) -------------------------
CREATE TABLE "notifications" (
  "id"         TEXT NOT NULL,
  "user_id"    TEXT NOT NULL,
  "type"       "NotificationType" NOT NULL,
  "title"      VARCHAR(300) NOT NULL,
  "body"       TEXT NOT NULL,
  "data"       JSONB,
  "is_read"    BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "notifications_user_id_is_read_created_at_idx"
  ON "notifications"("user_id", "is_read", "created_at");
