import { RecalculateCourseRatingUseCase } from './recalculate-course-rating.use-case';

const COURSE_ID = 101n;

describe('RecalculateCourseRatingUseCase', () => {
  let useCase: RecalculateCourseRatingUseCase;
  let ratingRead: any;
  let courseRating: any;
  let prisma: any;
  let ledgerCreate: jest.Mock;
  let tx: any;

  beforeEach(() => {
    ratingRead = {
      aggregateForCourse: jest.fn(),
      upsertSummary: jest.fn().mockResolvedValue(undefined),
    };
    courseRating = { applyRating: jest.fn().mockResolvedValue(undefined) };
    ledgerCreate = jest.fn().mockResolvedValue({});
    tx = { projectionEventLedger: { create: ledgerCreate } };
    prisma = {
      // Mirror PrismaService.$transaction(cb) → cb(tx).
      $transaction: jest.fn((cb: any) => cb(tx)),
    };

    useCase = new RecalculateCourseRatingUseCase(ratingRead, courseRating, prisma);
  });

  it('writes the computed average to both the summary projection and the course cache', async () => {
    ratingRead.aggregateForCourse.mockResolvedValue({
      courseId: COURSE_ID,
      ratingAvg: 4.33,
      ratingCount: 3,
    });

    await useCase.execute(COURSE_ID);

    // Read, summary upsert and cache write all share the one transaction client.
    expect(ratingRead.aggregateForCourse).toHaveBeenCalledWith(COURSE_ID, tx);
    expect(ratingRead.upsertSummary).toHaveBeenCalledWith(
      { courseId: COURSE_ID, ratingAvg: 4.33, ratingCount: 3 },
      tx,
    );
    expect(courseRating.applyRating).toHaveBeenCalledWith(
      COURSE_ID,
      { ratingAvg: 4.33, ratingCount: 3 },
      tx,
    );
  });

  it('handles the no-reviews case by writing 0 average / 0 count', async () => {
    ratingRead.aggregateForCourse.mockResolvedValue({
      courseId: COURSE_ID,
      ratingAvg: 0,
      ratingCount: 0,
    });

    await useCase.execute(COURSE_ID);

    expect(ratingRead.upsertSummary).toHaveBeenCalledWith(
      expect.objectContaining({ ratingAvg: 0, ratingCount: 0 }),
      tx,
    );
    expect(courseRating.applyRating).toHaveBeenCalledWith(
      COURSE_ID,
      { ratingAvg: 0, ratingCount: 0 },
      tx,
    );
  });

  describe('exactly-once via the projection ledger', () => {
    it('skips recompute when the event was already applied (ledger insert fails)', async () => {
      ledgerCreate.mockRejectedValue(new Error('duplicate key'));

      await useCase.execute(COURSE_ID, {
        eventId: 'evt-1',
        handlerName: 'ReviewProjectionHandler.onRatingEvent',
      });

      expect(ratingRead.aggregateForCourse).not.toHaveBeenCalled();
      expect(courseRating.applyRating).not.toHaveBeenCalled();
    });

    it('proceeds when the ledger claim succeeds', async () => {
      ratingRead.aggregateForCourse.mockResolvedValue({
        courseId: COURSE_ID,
        ratingAvg: 5,
        ratingCount: 1,
      });

      await useCase.execute(COURSE_ID, {
        eventId: 'evt-2',
        handlerName: 'ReviewProjectionHandler.onRatingEvent',
      });

      expect(ledgerCreate).toHaveBeenCalledWith({
        data: { eventId: 'evt-2', handlerName: 'ReviewProjectionHandler.onRatingEvent' },
      });
      expect(courseRating.applyRating).toHaveBeenCalledWith(
        COURSE_ID,
        { ratingAvg: 5, ratingCount: 1 },
        tx,
      );
    });
  });
});
