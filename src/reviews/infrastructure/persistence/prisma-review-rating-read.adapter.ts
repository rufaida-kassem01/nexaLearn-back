import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CourseRatingAggregate,
  ReviewRatingReadPort,
} from '../../application/ports/review-rating-read.port';

@Injectable()
export class PrismaReviewRatingReadAdapter extends ReviewRatingReadPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async aggregateForCourse(
    courseId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseRatingAggregate> {
    const db = tx ?? this.prisma;
    // SQL AVG over countable rows only (matches the partial index predicate).
    const rows = await db.$queryRaw<
      Array<{ avg: number | null; count: bigint }>
    >(Prisma.sql`
      SELECT AVG(rating)::float AS avg, COUNT(*)::bigint AS count
      FROM reviews
      WHERE course_id = ${courseId}
        AND is_deleted = false
        AND status <> 'HIDDEN'
    `);

    const row = rows[0];
    const count = row ? Number(row.count) : 0;
    const avg = count > 0 && row?.avg != null ? Math.round(row.avg * 100) / 100 : 0;

    return { courseId, ratingAvg: avg, ratingCount: count };
  }

  async upsertSummary(
    aggregate: CourseRatingAggregate,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    const ratingAvg = new Prisma.Decimal(aggregate.ratingAvg.toFixed(2));
    await db.courseRatingSummary.upsert({
      where: { courseId: aggregate.courseId },
      create: {
        courseId: aggregate.courseId,
        ratingAvg,
        ratingCount: aggregate.ratingCount,
      },
      update: {
        ratingAvg,
        ratingCount: aggregate.ratingCount,
      },
    });
  }
}
