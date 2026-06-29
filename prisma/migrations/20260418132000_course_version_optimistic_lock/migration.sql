-- Add optimistic lock version for course aggregate
ALTER TABLE "courses"
ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
