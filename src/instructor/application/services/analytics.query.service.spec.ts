import { NotFoundException } from '@nestjs/common';

import { AnalyticsQueryService } from './analytics.query.service';

/**
 * Unit tests for the Phase 10 analytics read side. PrismaService is fully
 * mocked — these assert pure data-transformation logic (rates, fees, dropoff,
 * monthly bucketing, privacy projection), not SQL behaviour (see int-spec).
 */
describe('AnalyticsQueryService', () => {
  const INSTRUCTOR_ID = 900n;
  const COURSE_ID = 101n;
  const PLATFORM_FEE_RATE = 0.2; // net = gross * 0.8

  let prisma: any;
  let service: AnalyticsQueryService;
  let prevFee: string | undefined;

  beforeEach(() => {
    prevFee = process.env.PLATFORM_FEE_RATE;
    process.env.PLATFORM_FEE_RATE = String(PLATFORM_FEE_RATE);

    prisma = {
      course: { findMany: jest.fn(), findFirst: jest.fn() },
      enrollment: { groupBy: jest.fn(), count: jest.fn(), findMany: jest.fn() },
      courseProgressView: { groupBy: jest.fn(), count: jest.fn(), findMany: jest.fn() },
      courseRatingSummary: { findMany: jest.fn(), findUnique: jest.fn() },
      transaction: { groupBy: jest.fn(), aggregate: jest.fn() },
      module: { findMany: jest.fn() },
      lesson: { findMany: jest.fn() },
      lessonAnalytics: { findMany: jest.fn() },
      quiz: { findMany: jest.fn() },
      quizAttempt: { groupBy: jest.fn() },
      discussionThread: { count: jest.fn() },
      certificate: { findMany: jest.fn() },
      $queryRaw: jest.fn(),
    };

    // The fee is read in the constructor, so build the service after env is set.
    service = new AnalyticsQueryService(prisma);
  });

  afterEach(() => {
    process.env.PLATFORM_FEE_RATE = prevFee;
    jest.clearAllMocks();
  });

  /** Owned-course stub for the assertOwnership() gate on course-scoped methods. */
  function ownsCourse() {
    prisma.course.findFirst.mockResolvedValue({
      instructorId: INSTRUCTOR_ID,
      title: 'Course',
      status: 'PUBLISHED',
    });
  }

  // ── getCourseSummaries ──────────────────────────────────────────────────────

  describe('getCourseSummaries', () => {
    it('computes completionRate (completed/total %) and net revenue (gross * (1 - fee))', async () => {
      prisma.course.findMany.mockResolvedValue([
        { id: COURSE_ID, title: 'TS Course', status: 'PUBLISHED' },
      ]);
      // 4 enrollments total, 3 of them ACTIVE.
      prisma.enrollment.groupBy.mockResolvedValue([
        { courseId: COURSE_ID, status: 'ACTIVE', _count: { _all: 3 } },
        { courseId: COURSE_ID, status: 'CANCELLED', _count: { _all: 1 } },
      ]);
      // 1 student completed the course.
      prisma.courseProgressView.groupBy.mockResolvedValue([
        { courseId: COURSE_ID, _count: { _all: 1 } },
      ]);
      prisma.courseRatingSummary.findMany.mockResolvedValue([
        { courseId: COURSE_ID, ratingAvg: 4.6, ratingCount: 12 },
      ]);
      prisma.transaction.groupBy.mockResolvedValue([
        { courseId: COURSE_ID, _sum: { amount: 100_000 } },
      ]);

      const [summary] = await service.getCourseSummaries(INSTRUCTOR_ID);

      expect(summary.totalEnrollments).toBe(4);
      expect(summary.activeEnrollments).toBe(3);
      // 1 / 4 = 25%
      expect(summary.completionRate).toBe(25);
      expect(summary.averageRating).toBe(4.6);
      expect(summary.totalReviews).toBe(12);
      expect(summary.grossRevenue).toBe(100_000);
      // 100000 * (1 - 0.2) = 80000
      expect(summary.netRevenue).toBe(80_000);
      // ids are stringified at the boundary
      expect(summary.courseId).toBe('101');
    });

    it('applies the configured platform fee rate to net revenue', async () => {
      process.env.PLATFORM_FEE_RATE = '0.3';
      service = new AnalyticsQueryService(prisma);

      prisma.course.findMany.mockResolvedValue([
        { id: COURSE_ID, title: 'C', status: 'PUBLISHED' },
      ]);
      prisma.enrollment.groupBy.mockResolvedValue([]);
      prisma.courseProgressView.groupBy.mockResolvedValue([]);
      prisma.courseRatingSummary.findMany.mockResolvedValue([]);
      prisma.transaction.groupBy.mockResolvedValue([
        { courseId: COURSE_ID, _sum: { amount: 50_000 } },
      ]);

      const [summary] = await service.getCourseSummaries(INSTRUCTOR_ID);

      // 50000 * (1 - 0.3) = 35000
      expect(summary.netRevenue).toBe(35_000);
    });

    it('sorts by totalEnrollments DESC', async () => {
      prisma.course.findMany.mockResolvedValue([
        { id: 1n, title: 'Few', status: 'PUBLISHED' },
        { id: 2n, title: 'Many', status: 'PUBLISHED' },
      ]);
      prisma.enrollment.groupBy.mockResolvedValue([
        { courseId: 1n, status: 'ACTIVE', _count: { _all: 2 } },
        { courseId: 2n, status: 'ACTIVE', _count: { _all: 9 } },
      ]);
      prisma.courseProgressView.groupBy.mockResolvedValue([]);
      prisma.courseRatingSummary.findMany.mockResolvedValue([]);
      prisma.transaction.groupBy.mockResolvedValue([]);

      const result = await service.getCourseSummaries(INSTRUCTOR_ID);

      expect(result.map((c) => c.courseId)).toEqual(['2', '1']);
    });

    it('returns an empty array when the instructor has no courses (no aggregation queries)', async () => {
      prisma.course.findMany.mockResolvedValue([]);

      const result = await service.getCourseSummaries(INSTRUCTOR_ID);

      expect(result).toEqual([]);
      expect(prisma.enrollment.groupBy).not.toHaveBeenCalled();
      expect(prisma.transaction.groupBy).not.toHaveBeenCalled();
    });

    it('defaults missing aggregates to zero (course with no enrollments/revenue/rating)', async () => {
      prisma.course.findMany.mockResolvedValue([
        { id: COURSE_ID, title: 'Empty', status: 'DRAFT' },
      ]);
      prisma.enrollment.groupBy.mockResolvedValue([]);
      prisma.courseProgressView.groupBy.mockResolvedValue([]);
      prisma.courseRatingSummary.findMany.mockResolvedValue([]);
      prisma.transaction.groupBy.mockResolvedValue([]);

      const [summary] = await service.getCourseSummaries(INSTRUCTOR_ID);

      expect(summary).toMatchObject({
        totalEnrollments: 0,
        activeEnrollments: 0,
        completionRate: 0, // no division by zero
        averageRating: 0,
        totalReviews: 0,
        grossRevenue: 0,
        netRevenue: 0,
      });
    });
  });

  // ── getLessonEngagement ─────────────────────────────────────────────────────

  describe('getLessonEngagement', () => {
    /** Helper to stub the ordered-lessons + analytics + attempts queries. */
    function setupLessons(opts: {
      lessons: { id: bigint; title: string; quizId?: bigint }[];
      analytics: { lessonId: bigint; views: number; completions: number; avgWatchTime: number }[];
      enrollments: number;
      attemptGroups?: { quizId: bigint; isPassed: boolean; _count: { _all: number } }[];
    }) {
      ownsCourse();
      prisma.module.findMany.mockResolvedValue([
        {
          orderIndex: 0,
          lessons: opts.lessons.map((l) => ({
            id: l.id,
            title: l.title,
            quiz: l.quizId != null ? { id: l.quizId } : null,
          })),
        },
      ]);
      prisma.lessonAnalytics.findMany.mockResolvedValue(opts.analytics);
      prisma.enrollment.count.mockResolvedValue(opts.enrollments);
      prisma.quizAttempt.groupBy.mockResolvedValue(opts.attemptGroups ?? []);
    }

    it('sets dropoffRate=null for the first lesson and 1 - cN/cN-1 for the rest', async () => {
      setupLessons({
        lessons: [
          { id: 1n, title: 'L1' },
          { id: 2n, title: 'L2' },
        ],
        analytics: [
          { lessonId: 1n, views: 100, completions: 80, avgWatchTime: 300 },
          { lessonId: 2n, views: 100, completions: 60, avgWatchTime: 250 },
        ],
        enrollments: 100,
      });

      const [l1, l2] = await service.getLessonEngagement(INSTRUCTOR_ID, COURSE_ID);

      expect(l1.dropoffRate).toBeNull();
      // 1 - 60/80 = 0.25 -> 25%
      expect(l2.dropoffRate).toBe(25);
    });

    it('returns dropoffRate=null when the previous lesson had zero completions (no div-by-zero)', async () => {
      setupLessons({
        lessons: [
          { id: 1n, title: 'L1' },
          { id: 2n, title: 'L2' },
        ],
        analytics: [
          { lessonId: 1n, views: 10, completions: 0, avgWatchTime: 0 },
          { lessonId: 2n, views: 10, completions: 5, avgWatchTime: 100 },
        ],
        enrollments: 10,
      });

      const [, l2] = await service.getLessonEngagement(INSTRUCTOR_ID, COURSE_ID);

      expect(l2.dropoffRate).toBeNull();
    });

    it('uses enrollments as the completionRate denominator when views = 0', async () => {
      setupLessons({
        lessons: [{ id: 1n, title: 'L1' }],
        analytics: [{ lessonId: 1n, views: 0, completions: 3, avgWatchTime: 0 }],
        enrollments: 4,
      });

      const [l1] = await service.getLessonEngagement(INSTRUCTOR_ID, COURSE_ID);

      // views=0 -> 3/4 = 75%
      expect(l1.completionRate).toBe(75);
    });

    it('sets hasQuiz only for lessons with a quiz, and quizPassRate=passed/total', async () => {
      setupLessons({
        lessons: [
          { id: 1n, title: 'L1', quizId: 7n }, // has quiz, has attempts
          { id: 2n, title: 'L2' }, // no quiz
        ],
        analytics: [
          { lessonId: 1n, views: 10, completions: 10, avgWatchTime: 100 },
          { lessonId: 2n, views: 10, completions: 8, avgWatchTime: 90 },
        ],
        enrollments: 10,
        attemptGroups: [
          { quizId: 7n, isPassed: true, _count: { _all: 8 } },
          { quizId: 7n, isPassed: false, _count: { _all: 2 } },
        ],
      });

      const [l1, l2] = await service.getLessonEngagement(INSTRUCTOR_ID, COURSE_ID);

      expect(l1.hasQuiz).toBe(true);
      // 8 passed / 10 total = 80%
      expect(l1.quizPassRate).toBe(80);
      expect(l2.hasQuiz).toBe(false);
      expect(l2.quizPassRate).toBeNull();
    });

    it('returns quizPassRate=null when a quiz exists but has no attempts', async () => {
      setupLessons({
        lessons: [{ id: 1n, title: 'L1', quizId: 7n }],
        analytics: [{ lessonId: 1n, views: 10, completions: 5, avgWatchTime: 50 }],
        enrollments: 10,
        attemptGroups: [], // no attempts
      });

      const [l1] = await service.getLessonEngagement(INSTRUCTOR_ID, COURSE_ID);

      expect(l1.hasQuiz).toBe(true);
      expect(l1.quizPassRate).toBeNull();
    });
  });

  // ── getRevenueBreakdown ─────────────────────────────────────────────────────

  describe('getRevenueBreakdown', () => {
    it('sums CHARGE as gross, REFUND as refunds, nets after fee, and buckets by year-month', async () => {
      ownsCourse();
      // 1st $queryRaw call -> monthly charge/refund buckets.
      prisma.$queryRaw
        .mockResolvedValueOnce([
          { month: new Date('2026-04-01T00:00:00.000Z'), gross: 100_000n, refunds: 0n },
          { month: new Date('2026-05-01T00:00:00.000Z'), gross: 200_000n, refunds: 50_000n },
        ])
        // 2nd $queryRaw call -> enrollment buckets.
        .mockResolvedValueOnce([
          { month: new Date('2026-04-01T00:00:00.000Z'), count: 10n },
          { month: new Date('2026-05-01T00:00:00.000Z'), count: 7n },
        ]);

      const result = await service.getRevenueBreakdown(INSTRUCTOR_ID, COURSE_ID);

      expect(result.totalGross).toBe(300_000);
      expect(result.totalRefunds).toBe(50_000);
      // net is computed on (gross - refunds), then fee — refunds are NOT ignored.
      // (300000 - 50000) * 0.8 = 200000
      expect(result.totalNet).toBe(200_000);
      // sanity: net must differ from naive gross*(1-fee) that ignores refunds
      expect(result.totalNet).not.toBe(Math.round(300_000 * 0.8));
      expect(result.platformFeeRate).toBe(PLATFORM_FEE_RATE);

      expect(result.monthly).toEqual([
        { month: '2026-04', grossRevenue: 100_000, refunds: 0, netRevenue: 80_000, enrollments: 10 },
        { month: '2026-05', grossRevenue: 200_000, refunds: 50_000, netRevenue: 120_000, enrollments: 7 },
      ]);
    });

    it('zero-fills enrollments for months that have revenue but no enrollment rows', async () => {
      ownsCourse();
      prisma.$queryRaw
        .mockResolvedValueOnce([
          { month: new Date('2026-06-01T00:00:00.000Z'), gross: 10_000n, refunds: 0n },
        ])
        .mockResolvedValueOnce([]); // no enrollment buckets

      const result = await service.getRevenueBreakdown(INSTRUCTOR_ID, COURSE_ID);

      expect(result.monthly[0].enrollments).toBe(0);
    });
  });

  // ── getEnrolledStudents ─────────────────────────────────────────────────────

  describe('getEnrolledStudents', () => {
    function setupStudents() {
      ownsCourse();
      prisma.enrollment.findMany.mockResolvedValue([
        {
          userId: 'u-active',
          status: 'ACTIVE',
          createdAt: new Date('2026-02-01T10:00:00.000Z'),
          user: { username: 'alice' },
        },
        {
          userId: 'u-new',
          status: 'PENDING',
          createdAt: new Date('2026-03-01T10:00:00.000Z'),
          user: { username: 'bob' },
        },
      ]);
      prisma.courseProgressView.findMany.mockResolvedValue([
        {
          userId: 'u-active',
          progressPercentage: 65,
          updatedAt: new Date('2026-06-01T14:05:00.000Z'),
        },
      ]);
      prisma.certificate.findMany.mockResolvedValue([{ userId: 'u-active' }]);
    }

    it('never exposes email — neither in the DTO nor in the selected columns', async () => {
      setupStudents();

      const { students } = await service.getEnrolledStudents(INSTRUCTOR_ID, COURSE_ID);

      for (const s of students) {
        expect(s).not.toHaveProperty('email');
      }
      // the query must not even request email — only username is selected.
      const select = prisma.enrollment.findMany.mock.calls[0][0].select;
      expect(select.user.select).toEqual({ username: true });
      expect(JSON.stringify(select)).not.toContain('email');
    });

    it('sets certificateEarned=true only when a certificate row exists', async () => {
      setupStudents();

      const { students } = await service.getEnrolledStudents(INSTRUCTOR_ID, COURSE_ID);
      const byId = Object.fromEntries(students.map((s) => [s.userId, s]));

      expect(byId['u-active'].certificateEarned).toBe(true);
      expect(byId['u-new'].certificateEarned).toBe(false);
    });

    it('derives lastActivityAt from the progress view (null when no progress row)', async () => {
      setupStudents();

      const { students } = await service.getEnrolledStudents(INSTRUCTOR_ID, COURSE_ID);
      const byId = Object.fromEntries(students.map((s) => [s.userId, s]));

      expect(byId['u-active'].lastActivityAt).toBe('2026-06-01T14:05:00.000Z');
      expect(byId['u-active'].progressPercentage).toBe(65);
      expect(byId['u-new'].lastActivityAt).toBeNull();
      expect(byId['u-new'].progressPercentage).toBe(0);
    });

    it('exposes username and enrollment fields', async () => {
      setupStudents();

      const { students } = await service.getEnrolledStudents(INSTRUCTOR_ID, COURSE_ID);

      expect(students[0]).toMatchObject({
        userId: 'u-active',
        username: 'alice',
        enrollmentStatus: 'ACTIVE',
        enrolledAt: '2026-02-01T10:00:00.000Z',
      });
    });
  });

  // ── ownership gate ──────────────────────────────────────────────────────────

  describe('ownership', () => {
    it('throws NotFound when the course is owned by a different instructor', async () => {
      prisma.course.findFirst.mockResolvedValue({
        instructorId: 999n, // not INSTRUCTOR_ID
        title: 'Someone else',
        status: 'PUBLISHED',
      });

      await expect(
        service.getRevenueBreakdown(INSTRUCTOR_ID, COURSE_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFound when the course does not exist', async () => {
      prisma.course.findFirst.mockResolvedValue(null);

      await expect(
        service.getLessonEngagement(INSTRUCTOR_ID, COURSE_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
