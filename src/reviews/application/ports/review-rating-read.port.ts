import { Prisma } from '@prisma/client';

export type CourseRatingAggregate = {
  courseId: bigint;
  ratingAvg: number; // rounded to 2dp; 0 when ratingCount === 0
  ratingCount: number; // PUBLISHED + FLAGGED, not deleted
};

/**
 * Rating read/projection side owned by the Review context. Computes the rating
 * from the source of truth (reviews table) with a single SQL AVG/COUNT — never
 * an incremental counter — and maintains the reviews-owned course_rating_summaries
 * projection. The course-cache copy is updated separately via CourseRatingWritePort.
 *
 * Both methods accept an optional transaction client so the recompute can run
 * the read, the summary upsert and the projection-ledger claim in one atomic unit.
 */
export abstract class ReviewRatingReadPort {
  abstract aggregateForCourse(
    courseId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseRatingAggregate>;

  abstract upsertSummary(
    aggregate: CourseRatingAggregate,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;
}
