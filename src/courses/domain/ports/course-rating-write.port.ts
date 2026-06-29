import { Prisma } from '@prisma/client';

export const COURSE_RATING_WRITE_PORT = Symbol('COURSE_RATING_WRITE_PORT');

/**
 * Write capability exposed by the Courses context so the Review context can
 * update the denormalized course rating cache WITHOUT importing CourseEntity or
 * CourseRepository. Implemented in courses/infrastructure; consumed by reviews.
 *
 * An optional transaction client lets the caller fold the cache write and its
 * outbox event into the same atomic unit as the rating recompute.
 */
export abstract class CourseRatingWritePort {
  abstract applyRating(
    courseId: bigint,
    rating: { ratingAvg: number; ratingCount: number },
    tx?: Prisma.TransactionClient,
  ): Promise<void>;
}
