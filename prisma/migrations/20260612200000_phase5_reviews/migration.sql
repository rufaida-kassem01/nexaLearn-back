-- Phase 5: Reviews & ratings.

-- Enums ----------------------------------------------------------------------
CREATE TYPE "ReviewStatus" AS ENUM ('PUBLISHED', 'FLAGGED', 'HIDDEN');
CREATE TYPE "ReviewFlagReason" AS ENUM (
  'AUTO_TOXICITY', 'AUTO_SPAM_LINKS', 'USER_REPORTED', 'INSTRUCTOR_DISPUTE'
);
CREATE TYPE "ReviewFlagStatus" AS ENUM ('OPEN', 'UPHELD', 'DISMISSED');

-- reviews --------------------------------------------------------------------
CREATE TABLE "reviews" (
  "id"         TEXT NOT NULL,
  "user_id"    TEXT NOT NULL,
  "course_id"  BIGINT NOT NULL,
  "rating"     INTEGER NOT NULL,
  "title"      VARCHAR(200),
  "body"       TEXT,
  "status"     "ReviewStatus" NOT NULL DEFAULT 'PUBLISHED',
  "is_deleted" BOOLEAN NOT NULL DEFAULT false,
  "edited_at"  TIMESTAMP(3),
  "version"    INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
  CONSTRAINT "reviews_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "reviews_course_id_fkey"
    FOREIGN KEY ("course_id") REFERENCES "courses"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "reviews_user_id_course_id_key"
  ON "reviews"("user_id", "course_id");
CREATE INDEX "reviews_course_id_created_at_idx"
  ON "reviews"("course_id", "created_at" DESC);
CREATE INDEX "reviews_course_id_is_deleted_idx"
  ON "reviews"("course_id", "is_deleted");
CREATE INDEX "reviews_user_id_idx"
  ON "reviews"("user_id");

-- Rating-eligibility partial index (predicate not expressible in Prisma schema).
-- Indexes ONLY the rows that count toward ratingAvg: not deleted, not hidden.
-- FLAGGED rows are intentionally included (they still count until a verdict).
CREATE INDEX "reviews_rating_eligible_idx"
  ON "reviews"("course_id")
  WHERE "is_deleted" = false AND "status" <> 'HIDDEN';

-- review_flags ---------------------------------------------------------------
CREATE TABLE "review_flags" (
  "id"                  TEXT NOT NULL,
  "review_id"           TEXT NOT NULL,
  "reason"              "ReviewFlagReason" NOT NULL,
  "status"              "ReviewFlagStatus" NOT NULL DEFAULT 'OPEN',
  "reported_by_user_id" TEXT,
  "note"                TEXT,
  "created_at"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolved_at"         TIMESTAMP(3),

  CONSTRAINT "review_flags_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "review_flags_review_id_fkey"
    FOREIGN KEY ("review_id") REFERENCES "reviews"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "review_flags_reported_by_user_id_fkey"
    FOREIGN KEY ("reported_by_user_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "review_flags_review_id_reported_by_user_id_key"
  ON "review_flags"("review_id", "reported_by_user_id");
CREATE INDEX "review_flags_status_created_at_idx"
  ON "review_flags"("status", "created_at");
CREATE INDEX "review_flags_review_id_idx"
  ON "review_flags"("review_id");

-- course_rating_summaries ----------------------------------------------------
CREATE TABLE "course_rating_summaries" (
  "course_id"    BIGINT NOT NULL,
  "rating_avg"   DECIMAL(3,2) NOT NULL DEFAULT 0,
  "rating_count" INTEGER NOT NULL DEFAULT 0,
  "updated_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "course_rating_summaries_pkey" PRIMARY KEY ("course_id"),
  CONSTRAINT "course_rating_summaries_course_id_fkey"
    FOREIGN KEY ("course_id") REFERENCES "courses"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
