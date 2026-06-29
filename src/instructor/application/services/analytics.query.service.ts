import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../../prisma/prisma.service';
import {
  CourseDetailAnalyticsDto,
  CourseSummaryDto,
  LessonEngagementDto,
  PaginatedStudentsDto,
  QuizStatsDto,
  RevenueBreakdownDto,
  RevenueMonthlyBucketDto,
  StudentProgressDto,
} from '../dtos/analytics.dtos';

/**
 * Phase 10 — Instructor Analytics read side (CQRS-lite).
 *
 * On-demand aggregation: each read model is produced by a small, fixed number
 * of aggregation queries (no N+1, no per-row app loops over other contexts).
 * Migrate a metric to a pre-computed/materialized projection once a course
 * crosses ~10k enrollments or p95 latency regresses — callers depend on these
 * method signatures, not on the SQL, so the swap is invisible to them.
 *
 * Ownership: every course-scoped method asserts the course belongs to the
 * authenticated instructor and returns 404 (not 403) when it does not, so the
 * API does not leak the existence of courses the instructor does not own.
 */
@Injectable()
export class AnalyticsQueryService {
  /** Platform commission as a fraction (0-1). Net = gross x (1 - rate). */
  private readonly platformFeeRate: number;

  constructor(private readonly prisma: PrismaService) {
    const raw = Number(process.env.PLATFORM_FEE_RATE);
    this.platformFeeRate = Number.isFinite(raw) && raw >= 0 && raw < 1 ? raw : 0.2;
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private pct(numerator: number, denominator: number): number {
    if (!denominator || denominator <= 0) return 0;
    return Math.round((numerator / denominator) * 1000) / 10; // 1 decimal place
  }

  private net(grossCents: number): number {
    return Math.round(grossCents * (1 - this.platformFeeRate));
  }

  /**
   * Asserts the course exists and is owned by this instructor. The check that
   * gates every course-scoped read. Not-owned and not-found both surface as 404.
   */
  private async assertOwnership(instructorId: bigint, courseId: bigint): Promise<{ title: string; status: string }> {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, isDeleted: false },
      select: { instructorId: true, title: true, status: true },
    });
    if (!course || course.instructorId !== instructorId) {
      throw new NotFoundException('Course not found.');
    }
    return { title: course.title, status: course.status };
  }

  // ── 1. Course summaries (all of an instructor's courses) ────────────────────

  async getCourseSummaries(instructorId: bigint): Promise<CourseSummaryDto[]> {
    const courses = await this.prisma.course.findMany({
      where: { instructorId, isDeleted: false },
      select: { id: true, title: true, status: true },
    });
    if (courses.length === 0) return [];

    const courseIds = courses.map((c) => c.id);

    // A fixed set of grouped aggregations across the whole course set — never a
    // per-course fan-out. Each returns one row per course; we index by courseId.
    const [enrollmentGroups, completedGroups, ratingSummaries, revenueRows] = await Promise.all([
      this.prisma.enrollment.groupBy({
        by: ['courseId', 'status'],
        where: { courseId: { in: courseIds } },
        _count: { _all: true },
      }),
      this.prisma.courseProgressView.groupBy({
        by: ['courseId'],
        where: { courseId: { in: courseIds }, courseCompletedEmitted: true },
        _count: { _all: true },
      }),
      this.prisma.courseRatingSummary.findMany({
        where: { courseId: { in: courseIds } },
        select: { courseId: true, ratingAvg: true, ratingCount: true },
      }),
      this.prisma.transaction.groupBy({
        by: ['courseId'],
        where: { courseId: { in: courseIds }, type: 'CHARGE' },
        _sum: { amount: true },
      }),
    ]);

    const totalByCourse = new Map<string, number>();
    const activeByCourse = new Map<string, number>();
    for (const g of enrollmentGroups) {
      const key = g.courseId.toString();
      totalByCourse.set(key, (totalByCourse.get(key) ?? 0) + g._count._all);
      if (g.status === 'ACTIVE') {
        activeByCourse.set(key, (activeByCourse.get(key) ?? 0) + g._count._all);
      }
    }
    const completedByCourse = new Map(completedGroups.map((g) => [g.courseId.toString(), g._count._all]));
    const ratingByCourse = new Map(ratingSummaries.map((r) => [r.courseId.toString(), r]));
    const grossByCourse = new Map(revenueRows.map((r) => [r.courseId.toString(), r._sum.amount ?? 0]));

    const summaries = courses.map((course) => {
      const key = course.id.toString();
      const total = totalByCourse.get(key) ?? 0;
      const active = activeByCourse.get(key) ?? 0;
      const completed = completedByCourse.get(key) ?? 0;
      const rating = ratingByCourse.get(key);
      const gross = grossByCourse.get(key) ?? 0;

      const dto: CourseSummaryDto = {
        courseId: key,
        title: course.title,
        status: course.status,
        totalEnrollments: total,
        activeEnrollments: active,
        completionRate: this.pct(completed, total),
        averageRating: rating ? Number(rating.ratingAvg) : 0,
        totalReviews: rating ? rating.ratingCount : 0,
        grossRevenue: gross,
        netRevenue: this.net(gross),
      };
      return dto;
    });

    summaries.sort((a, b) => b.totalEnrollments - a.totalEnrollments);
    return summaries;
  }

  // ── 2. Detailed analytics for one course ────────────────────────────────────

  async getCourseDetailAnalytics(
    instructorId: bigint,
    courseId: bigint,
    dateFilter?: { from: Date; to: Date },
  ): Promise<CourseDetailAnalyticsDto> {
    const course = await this.assertOwnership(instructorId, courseId);

    // Per-metric timestamp filtering: each metric filters on its own
    // semantically-correct column (enrollment.createdAt, transaction.createdAt).
    const enrollmentWhere: Prisma.EnrollmentWhereInput = { courseId };
    const txWhere: Prisma.TransactionWhereInput = { courseId };
    if (dateFilter) {
      enrollmentWhere.createdAt = { gte: dateFilter.from, lte: dateFilter.to };
      txWhere.createdAt = { gte: dateFilter.from, lte: dateFilter.to };
    }

    const lessonIds = await this.lessonIdsForCourse(courseId);

    const [
      enrollmentGroups,
      completedCount,
      rating,
      chargeAgg,
      refundAgg,
      quizzes,
      openThreads,
    ] = await Promise.all([
      this.prisma.enrollment.groupBy({
        by: ['status'],
        where: enrollmentWhere,
        _count: { _all: true },
      }),
      this.prisma.courseProgressView.count({
        where: { courseId, courseCompletedEmitted: true },
      }),
      this.prisma.courseRatingSummary.findUnique({
        where: { courseId },
        select: { ratingAvg: true, ratingCount: true },
      }),
      this.prisma.transaction.aggregate({
        where: { ...txWhere, type: 'CHARGE' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.transaction.aggregate({
        where: { ...txWhere, type: 'REFUND' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      lessonIds.length
        ? this.prisma.quiz.findMany({
            where: { lessonId: { in: lessonIds }, isDeleted: false, isPublished: true },
            select: { id: true },
          })
        : Promise.resolve([] as { id: bigint }[]),
      this.prisma.discussionThread.count({
        where: { courseId, isResolved: false, isHidden: false },
      }),
    ]);

    let total = 0;
    let active = 0;
    for (const g of enrollmentGroups) {
      total += g._count._all;
      if (g.status === 'ACTIVE') active += g._count._all;
    }

    const gross = chargeAgg._sum.amount ?? 0;
    const chargeCount = chargeAgg._count._all;
    const refundCount = refundAgg._count._all;

    const quizIds = quizzes.map((q) => q.id);
    const avgQuizPassRate = await this.averagePassRateAcrossQuizzes(quizIds);
    const avgResponseTime = await this.averageInstructorResponseHours(courseId);

    return {
      courseId: courseId.toString(),
      title: course.title,
      status: course.status,
      totalEnrollments: total,
      activeEnrollments: active,
      completionRate: this.pct(completedCount, total),
      averageRating: rating ? Number(rating.ratingAvg) : 0,
      totalReviews: rating ? rating.ratingCount : 0,
      grossRevenue: gross,
      netRevenue: this.net(gross),
      refundCount,
      refundRate: this.pct(refundCount, chargeCount),
      quizCount: quizIds.length,
      avgQuizPassRate,
      openDiscussionThreads: openThreads,
      avgResponseTime,
    };
  }

  // ── 3. Lesson engagement + dropoff ──────────────────────────────────────────

  async getLessonEngagement(instructorId: bigint, courseId: bigint): Promise<LessonEngagementDto[]> {
    await this.assertOwnership(instructorId, courseId);

    // Ordered lessons across the course (module order, then lesson order).
    const modules = await this.prisma.module.findMany({
      where: { courseId, isDeleted: false },
      orderBy: { orderIndex: 'asc' },
      select: {
        orderIndex: true,
        lessons: {
          where: { isDeleted: false },
          orderBy: { orderIndex: 'asc' },
          select: { id: true, title: true, quiz: { select: { id: true } } },
        },
      },
    });

    const orderedLessons = modules.flatMap((m) => m.lessons);
    if (orderedLessons.length === 0) return [];

    const lessonIds = orderedLessons.map((l) => l.id);
    const quizIds = orderedLessons.map((l) => l.quiz?.id).filter((id): id is bigint => id != null);

    // Total active enrollments — denominator fallback when a lesson has 0 views.
    const [analytics, enrollments, passByQuiz] = await Promise.all([
      this.prisma.lessonAnalytics.findMany({
        where: { lessonId: { in: lessonIds } },
        select: { lessonId: true, views: true, completions: true, avgWatchTime: true },
      }),
      this.prisma.enrollment.count({ where: { courseId } }),
      this.passRateByQuiz(quizIds),
    ]);

    const analyticsByLesson = new Map(analytics.map((a) => [a.lessonId.toString(), a]));

    const out: LessonEngagementDto[] = [];
    let prevCompletions: number | null = null;
    let globalIndex = 0;

    for (const lesson of orderedLessons) {
      const a = analyticsByLesson.get(lesson.id.toString());
      const views = a?.views ?? 0;
      const completions = a?.completions ?? 0;
      const completionRate = views > 0 ? this.pct(completions, views) : this.pct(completions, enrollments);

      // dropoffRate = 1 - completions[N]/completions[N-1], as a percentage.
      // Null for the first lesson AND when the previous lesson had zero
      // completions — there is no base to measure dropoff against, so we report
      // "unknown" rather than a misleading 0 or a division by zero.
      let dropoffRate: number | null = null;
      if (prevCompletions !== null && prevCompletions > 0) {
        dropoffRate = this.pct(prevCompletions - completions, prevCompletions);
        if (dropoffRate < 0) dropoffRate = 0; // a lesson can't gain completers vs its predecessor
      }

      // Null when the lesson has no quiz OR the quiz has no finished attempts;
      // 0 only means "had attempts, none passed".
      const quizId = lesson.quiz?.id;
      const quizKey = quizId?.toString();
      const quizPassRate = quizKey != null && passByQuiz.has(quizKey) ? passByQuiz.get(quizKey)! : null;

      out.push({
        lessonId: lesson.id.toString(),
        title: lesson.title,
        orderIndex: globalIndex,
        viewCount: views,
        completionCount: completions,
        completionRate,
        avgWatchSeconds: a?.avgWatchTime ?? 0,
        dropoffRate,
        hasQuiz: quizId != null,
        quizPassRate,
      });

      prevCompletions = completions;
      globalIndex += 1;
    }

    return out;
  }

  // ── 4. Revenue breakdown with monthly buckets ───────────────────────────────

  async getRevenueBreakdown(
    instructorId: bigint,
    courseId: bigint,
    year?: number,
  ): Promise<RevenueBreakdownDto> {
    await this.assertOwnership(instructorId, courseId);

    const range = year
      ? { from: new Date(Date.UTC(year, 0, 1)), to: new Date(Date.UTC(year + 1, 0, 1)) }
      : null;

    // Monthly buckets via DATE_TRUNC; CHARGE and REFUND aggregated separately
    // (never netted in one signed sum — refund sign conventions vary by gateway).
    type Bucket = { month: Date; gross: bigint; refunds: bigint };
    const monthRows = await this.prisma.$queryRaw<Bucket[]>(Prisma.sql`
      SELECT date_trunc('month', t.created_at) AS month,
             COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'CHARGE'), 0) AS gross,
             COALESCE(SUM(t.amount) FILTER (WHERE t.type = 'REFUND'), 0) AS refunds
      FROM transactions t
      WHERE t.course_id = ${courseId}
        ${range ? Prisma.sql`AND t.created_at >= ${range.from} AND t.created_at < ${range.to}` : Prisma.empty}
      GROUP BY 1
      ORDER BY 1 ASC
    `);

    type EnrollBucket = { month: Date; count: bigint };
    const enrollRows = await this.prisma.$queryRaw<EnrollBucket[]>(Prisma.sql`
      SELECT date_trunc('month', e.created_at) AS month, COUNT(*) AS count
      FROM enrollments e
      WHERE e.course_id = ${courseId}
        ${range ? Prisma.sql`AND e.created_at >= ${range.from} AND e.created_at < ${range.to}` : Prisma.empty}
      GROUP BY 1
      ORDER BY 1 ASC
    `);

    const enrollByMonth = new Map(enrollRows.map((r) => [this.monthKey(r.month), Number(r.count)]));

    let totalGross = 0;
    let totalRefunds = 0;
    const monthly: RevenueMonthlyBucketDto[] = monthRows.map((row) => {
      const gross = Number(row.gross);
      const refunds = Number(row.refunds);
      totalGross += gross;
      totalRefunds += refunds;
      const key = this.monthKey(row.month);
      return {
        month: key,
        grossRevenue: gross,
        refunds,
        netRevenue: this.net(gross - refunds),
        enrollments: enrollByMonth.get(key) ?? 0,
      };
    });

    return {
      totalGross,
      totalRefunds,
      totalNet: this.net(totalGross - totalRefunds),
      platformFeeRate: this.platformFeeRate,
      monthly,
    };
  }

  // ── 5. Enrolled students (keyset paginated) ─────────────────────────────────

  async getEnrolledStudents(
    instructorId: bigint,
    courseId: bigint,
    cursor?: string,
    limit?: number,
  ): Promise<PaginatedStudentsDto> {
    await this.assertOwnership(instructorId, courseId);

    const take = Math.min(Math.max(limit ?? 25, 1), 100);

    // Keyset pagination on (enrolledAt, userId) — stable under concurrent
    // enrollment, unlike OFFSET. Cursor is "<iso>|<userId>".
    let cursorFilter: Prisma.EnrollmentWhereInput = {};
    if (cursor) {
      const [iso, userId] = cursor.split('|');
      const at = new Date(iso);
      if (!Number.isNaN(at.getTime()) && userId) {
        cursorFilter = {
          OR: [
            { createdAt: { gt: at } },
            { createdAt: at, userId: { gt: userId } },
          ],
        };
      }
    }

    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId, ...cursorFilter },
      orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
      take: take + 1,
      select: {
        userId: true,
        status: true,
        createdAt: true,
        // Privacy: username only — email is never selected, so it cannot cross
        // the API boundary. No join to the student's other enrollments exists.
        user: { select: { username: true } },
      },
    });

    const hasMore = enrollments.length > take;
    const page = hasMore ? enrollments.slice(0, take) : enrollments;
    const userIds = page.map((e) => e.userId);

    const [progressViews, certificates] = await Promise.all([
      this.prisma.courseProgressView.findMany({
        where: { courseId, userId: { in: userIds } },
        select: { userId: true, progressPercentage: true, updatedAt: true },
      }),
      this.prisma.certificate.findMany({
        where: { courseId, userId: { in: userIds } },
        select: { userId: true },
      }),
    ]);

    const progressByUser = new Map(progressViews.map((p) => [p.userId, p]));
    const certifiedUsers = new Set(certificates.map((c) => c.userId));

    const students: StudentProgressDto[] = page.map((e) => {
      const progress = progressByUser.get(e.userId);
      return {
        userId: e.userId,
        username: e.user.username,
        enrollmentStatus: e.status,
        enrolledAt: e.createdAt.toISOString(),
        progressPercentage: progress?.progressPercentage ?? 0,
        lastActivityAt: progress?.updatedAt ? progress.updatedAt.toISOString() : null,
        certificateEarned: certifiedUsers.has(e.userId),
      };
    });

    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? `${last.createdAt.toISOString()}|${last.userId}` : null;

    return { students, nextCursor };
  }

  // ── 6. Quiz stats per lesson ────────────────────────────────────────────────

  async getQuizStats(instructorId: bigint, courseId: bigint): Promise<QuizStatsDto[]> {
    await this.assertOwnership(instructorId, courseId);

    // Lessons (with quiz) in course order.
    const modules = await this.prisma.module.findMany({
      where: { courseId, isDeleted: false },
      orderBy: { orderIndex: 'asc' },
      select: {
        lessons: {
          where: { isDeleted: false, quiz: { isNot: null } },
          orderBy: { orderIndex: 'asc' },
          select: {
            id: true,
            title: true,
            quiz: { select: { id: true, title: true, isDeleted: true } },
          },
        },
      },
    });

    const lessons = modules
      .flatMap((m) => m.lessons)
      .filter((l) => l.quiz && !l.quiz.isDeleted);
    if (lessons.length === 0) return [];

    const quizIds = lessons.map((l) => l.quiz!.id);

    // Count only finished attempts (SUBMITTED or GRADED); IN_PROGRESS/ABANDONED
    // would distort pass rates and averages.
    const [statusGroups, scoreAggs] = await Promise.all([
      this.prisma.quizAttempt.groupBy({
        by: ['quizId', 'isPassed'],
        where: { quizId: { in: quizIds }, status: { in: ['SUBMITTED', 'GRADED'] } },
        _count: { _all: true },
      }),
      this.prisma.quizAttempt.groupBy({
        by: ['quizId'],
        where: { quizId: { in: quizIds }, status: { in: ['SUBMITTED', 'GRADED'] } },
        _avg: { score: true },
      }),
    ]);

    const passedByQuiz = new Map<string, number>();
    const totalByQuiz = new Map<string, number>();
    for (const g of statusGroups) {
      const key = g.quizId.toString();
      totalByQuiz.set(key, (totalByQuiz.get(key) ?? 0) + g._count._all);
      if (g.isPassed) passedByQuiz.set(key, (passedByQuiz.get(key) ?? 0) + g._count._all);
    }
    const avgByQuiz = new Map(scoreAggs.map((a) => [a.quizId.toString(), a._avg.score ?? 0]));

    return lessons.map((lesson) => {
      const quiz = lesson.quiz!;
      const key = quiz.id.toString();
      const passed = passedByQuiz.get(key) ?? 0;
      const total = totalByQuiz.get(key) ?? 0;
      return {
        lessonId: lesson.id.toString(),
        lessonTitle: lesson.title,
        quizId: key,
        quizTitle: quiz.title,
        totalAttempts: total,
        passedAttempts: passed,
        passRate: this.pct(passed, total),
        averageScore: Math.round((avgByQuiz.get(key) ?? 0) * 10) / 10,
      };
    });
  }

  // ── Internal aggregation helpers ────────────────────────────────────────────

  private async lessonIdsForCourse(courseId: bigint): Promise<bigint[]> {
    const lessons = await this.prisma.lesson.findMany({
      where: { isDeleted: false, module: { courseId, isDeleted: false } },
      select: { id: true },
    });
    return lessons.map((l) => l.id);
  }

  /** Pass rate (0-100) per quiz over finished attempts, keyed by quizId string. */
  private async passRateByQuiz(quizIds: bigint[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (quizIds.length === 0) return map;

    const groups = await this.prisma.quizAttempt.groupBy({
      by: ['quizId', 'isPassed'],
      where: { quizId: { in: quizIds }, status: { in: ['SUBMITTED', 'GRADED'] } },
      _count: { _all: true },
    });

    const passed = new Map<string, number>();
    const total = new Map<string, number>();
    for (const g of groups) {
      const key = g.quizId.toString();
      total.set(key, (total.get(key) ?? 0) + g._count._all);
      if (g.isPassed) passed.set(key, (passed.get(key) ?? 0) + g._count._all);
    }
    for (const [key, t] of total) {
      map.set(key, this.pct(passed.get(key) ?? 0, t));
    }
    return map;
  }

  /** Mean of per-quiz pass rates (0-100) across the supplied quizzes. */
  private async averagePassRateAcrossQuizzes(quizIds: bigint[]): Promise<number> {
    if (quizIds.length === 0) return 0;
    const byQuiz = await this.passRateByQuiz(quizIds);
    if (byQuiz.size === 0) return 0;
    let sum = 0;
    for (const v of byQuiz.values()) sum += v;
    return Math.round((sum / byQuiz.size) * 10) / 10;
  }

  /**
   * Average hours from thread creation to the first instructor reply, across
   * threads that received one. Null when there are no instructor replies.
   */
  private async averageInstructorResponseHours(courseId: bigint): Promise<number | null> {
    const rows = await this.prisma.$queryRaw<{ avg_hours: number | null }[]>(Prisma.sql`
      SELECT AVG(EXTRACT(EPOCH FROM (first_reply.created_at - th.created_at)) / 3600.0) AS avg_hours
      FROM discussion_threads th
      JOIN LATERAL (
        SELECT p.created_at
        FROM discussion_posts p
        WHERE p.thread_id = th.id
          AND p.is_instructor_post = true
          AND p.is_hidden = false
        ORDER BY p.created_at ASC
        LIMIT 1
      ) first_reply ON true
      WHERE th.course_id = ${courseId}
        AND th.is_hidden = false
    `);
    const avg = rows[0]?.avg_hours;
    return avg == null ? null : Math.round(Number(avg) * 10) / 10;
  }

  private monthKey(d: Date): string {
    const year = d.getUTCFullYear();
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  }
}
