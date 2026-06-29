-- Phase 4: Course discovery & search read models.

CREATE TABLE "course_search_index" (
  "course_id" BIGINT NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "description" TEXT,
  "instructor_id" BIGINT NOT NULL,
  "instructor_name" VARCHAR(100),
  "category_id" BIGINT,
  "category_name" VARCHAR(160),
  "language" VARCHAR(10) NOT NULL DEFAULT 'en',
  "level" VARCHAR(32) NOT NULL,
  "price_in_cents" INTEGER NOT NULL DEFAULT 0,
  "enrollment_count" INTEGER NOT NULL DEFAULT 0,
  "rating_avg" DECIMAL(3,2),
  "thumbnail_url" TEXT,
  "status" VARCHAR(32) NOT NULL DEFAULT 'PUBLISHED',
  "is_deleted" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "published_at" TIMESTAMP(3),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "search_vector" tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce("title", '')), 'A') ||
    setweight(to_tsvector('english', coalesce("description", '')), 'B') ||
    setweight(to_tsvector('english', coalesce("instructor_name", '')), 'C')
  ) STORED,

  CONSTRAINT "course_search_index_pkey" PRIMARY KEY ("course_id")
);

CREATE INDEX "course_search_index_is_active_idx" ON "course_search_index"("is_active");
CREATE INDEX "course_search_index_status_idx" ON "course_search_index"("status");
CREATE INDEX "course_search_index_is_deleted_idx" ON "course_search_index"("is_deleted");
CREATE INDEX "course_search_index_language_idx" ON "course_search_index"("language");
CREATE INDEX "course_search_index_level_idx" ON "course_search_index"("level");
CREATE INDEX "course_search_index_category_id_idx" ON "course_search_index"("category_id");
CREATE INDEX "course_search_index_instructor_id_idx" ON "course_search_index"("instructor_id");
CREATE INDEX "course_search_index_search_vector_gin_idx" ON "course_search_index" USING GIN ("search_vector");

CREATE TABLE "search_instructors" (
  "id" TEXT NOT NULL,
  "user_id" BIGINT NOT NULL,
  "display_name" VARCHAR(100),
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "search_instructors_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "search_instructors_user_id_key" ON "search_instructors"("user_id");

CREATE TABLE "search_categories" (
  "id" BIGSERIAL NOT NULL,
  "parent_id" BIGINT,
  "name" VARCHAR(160) NOT NULL,
  "slug" VARCHAR(180) NOT NULL,
  "description" TEXT,
  "icon_url" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "order_index" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "search_categories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "search_categories_parent_id_fkey"
    FOREIGN KEY ("parent_id") REFERENCES "search_categories"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "search_categories_slug_key" ON "search_categories"("slug");
CREATE INDEX "search_categories_parent_id_idx" ON "search_categories"("parent_id");
CREATE INDEX "search_categories_is_active_idx" ON "search_categories"("is_active");
CREATE INDEX "search_categories_order_index_idx" ON "search_categories"("order_index");
