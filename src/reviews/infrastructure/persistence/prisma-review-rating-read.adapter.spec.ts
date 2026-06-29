import { Prisma } from '@prisma/client';
import { PrismaReviewRatingReadAdapter } from './prisma-review-rating-read.adapter';

const COURSE_ID = 101n;

describe('PrismaReviewRatingReadAdapter', () => {
  let adapter: PrismaReviewRatingReadAdapter;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      $queryRaw: jest.fn(),
      courseRatingSummary: { upsert: jest.fn().mockResolvedValue(undefined) },
    };
    adapter = new PrismaReviewRatingReadAdapter(prisma);
  });

  describe('aggregateForCourse — correct AVG calculation', () => {
    it('rounds the SQL average to two decimals', async () => {
      prisma.$queryRaw.mockResolvedValue([{ avg: 4.333333, count: 3n }]);

      const result = await adapter.aggregateForCourse(COURSE_ID);

      expect(result).toEqual({ courseId: COURSE_ID, ratingAvg: 4.33, ratingCount: 3 });
    });

    it('returns the exact value for whole-number averages', async () => {
      prisma.$queryRaw.mockResolvedValue([{ avg: 5, count: 2n }]);

      const result = await adapter.aggregateForCourse(COURSE_ID);

      expect(result).toEqual({ courseId: COURSE_ID, ratingAvg: 5, ratingCount: 2 });
    });

    it('rounds half-up at the second decimal', async () => {
      prisma.$queryRaw.mockResolvedValue([{ avg: 3.125, count: 4n }]);

      const result = await adapter.aggregateForCourse(COURSE_ID);

      expect(result.ratingAvg).toBe(3.13);
    });
  });

  describe('aggregateForCourse — no reviews', () => {
    it('returns 0 average and 0 count when AVG is null', async () => {
      prisma.$queryRaw.mockResolvedValue([{ avg: null, count: 0n }]);

      const result = await adapter.aggregateForCourse(COURSE_ID);

      expect(result).toEqual({ courseId: COURSE_ID, ratingAvg: 0, ratingCount: 0 });
    });

    it('returns 0 average when the query yields no rows', async () => {
      prisma.$queryRaw.mockResolvedValue([]);

      const result = await adapter.aggregateForCourse(COURSE_ID);

      expect(result).toEqual({ courseId: COURSE_ID, ratingAvg: 0, ratingCount: 0 });
    });
  });

  describe('upsertSummary', () => {
    it('upserts the summary with a 2dp Decimal rating', async () => {
      await adapter.upsertSummary({ courseId: COURSE_ID, ratingAvg: 4.33, ratingCount: 3 });

      expect(prisma.courseRatingSummary.upsert).toHaveBeenCalledTimes(1);
      const arg = prisma.courseRatingSummary.upsert.mock.calls[0][0];
      expect(arg.where).toEqual({ courseId: COURSE_ID });
      expect(arg.create.ratingCount).toBe(3);
      expect(arg.update.ratingCount).toBe(3);
      expect(arg.create.ratingAvg).toBeInstanceOf(Prisma.Decimal);
      expect(arg.create.ratingAvg.toString()).toBe('4.33');
    });
  });
});
