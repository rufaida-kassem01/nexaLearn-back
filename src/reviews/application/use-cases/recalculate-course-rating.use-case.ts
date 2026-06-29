import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import {
  COURSE_RATING_WRITE_PORT,
  CourseRatingWritePort,
} from '../../../courses/domain/ports/course-rating-write.port';
import { ReviewRatingReadPort } from '../ports/review-rating-read.port';
import { REVIEW_RATING_READ_PORT } from '../../domain/repositories/tokens';

/**
 * Recomputes a course's rating from the reviews table (SQL AVG, not an
 * incremental counter) and writes it through the Courses write port. A full
 * recompute is idempotent by construction, which suits at-least-once delivery.
 *
 * The projection-ledger claim, the summary upsert and the course-cache write
 * (with its outbox event) all run in ONE transaction. This closes a drift
 * window: previously the ledger claim committed in its own transaction, so a
 * crash after the claim but before the writes left the event permanently
 * "applied" yet never projected. Now either everything commits or the claim
 * rolls back and the event is redelivered.
 */
@Injectable()
export class RecalculateCourseRatingUseCase {
  constructor(
    @Inject(REVIEW_RATING_READ_PORT)
    private readonly ratingRead: ReviewRatingReadPort,
    @Inject(COURSE_RATING_WRITE_PORT)
    private readonly courseRating: CourseRatingWritePort,
    private readonly prisma: PrismaService,
  ) {}

  async execute(
    courseId: bigint,
    projection?: { eventId: string; handlerName: string },
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (projection) {
        const claimed = await tryBeginProjectionEvent({
          tx,
          eventId: projection.eventId,
          handlerName: projection.handlerName,
        });
        // Duplicate claim aborts this transaction; returning rolls it back as a
        // no-op (the event was already applied). On a genuine claim, the tx is
        // healthy and the writes below commit atomically with the ledger row.
        if (!claimed) return;
      }

      const aggregate = await this.ratingRead.aggregateForCourse(courseId, tx);
      // Reviews-owned projection (system of record for ratings).
      await this.ratingRead.upsertSummary(aggregate, tx);
      // Denormalized course cache (+ emits courses.rating.updated for search).
      await this.courseRating.applyRating(
        courseId,
        {
          ratingAvg: aggregate.ratingAvg,
          ratingCount: aggregate.ratingCount,
        },
        tx,
      );
    });
  }
}
