import { Test, TestingModule } from '@nestjs/testing';
import { execSync } from 'node:child_process';

import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { AnalyticsQueryService } from './application/services/analytics.query.service';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';

/**
 * Phase 10 analytics integration test (RUN_TESTCONTAINERS=1).
 *
 * Drives real Postgres aggregation (groupBy + raw DATE_TRUNC SQL) end-to-end
 * through AnalyticsQueryService. Seeds a course directly via Prisma and calls
 * the read service — the HTTP/guard layer is covered by the e2e spec.
 *
 * Note: completions/views for lesson engagement come from the LessonAnalytics
 * projection (maintained by the Progress context), and averageRating from the
 * CourseRatingSummary projection (Reviews context). We seed those projections
 * directly, mirroring what those contexts would have written.
 */
describe('Instructor analytics (integration)', () => {
  let app: TestingModule;
  let prisma: PrismaService;
  let analytics: AnalyticsQueryService;
  let enabled = false;

  // High, fixed ids unlikely to collide with seed data.
  const INSTRUCTOR_ID = '8100001';
  const instructorBig = BigInt(INSTRUCTOR_ID);
  const studentIds = ['8100101', '8100102', '8100103'];

  let courseId: bigint;
  let lesson1Id: bigint;
  let lesson2Id: bigint;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });

    app = await Test.createTestingModule({ imports: [AppModule] }).compile();
    prisma = app.get(PrismaService);
    analytics = app.get(AnalyticsQueryService);

    await seed();
  }, 120000);

  afterAll(async () => {
    if (enabled) await prisma.$disconnect();
    await stopTestContainers();
  });

  async function seed() {
    // Instructor (numeric id so sub === instructorId convention holds).
    await prisma.user.create({
      data: {
        id: INSTRUCTOR_ID,
        username: `inst_${INSTRUCTOR_ID}`,
        email: `inst_${INSTRUCTOR_ID}@example.com`,
        passwordHash: 'x',
      },
    });

    // Course with one module and two ordered lessons.
    const course = await prisma.course.create({
      data: {
        instructorId: instructorBig,
        title: 'Analytics Course',
        status: 'PUBLISHED',
        modules: {
          create: {
            title: 'M1',
            orderIndex: 1,
            isPublished: true,
            lessons: {
              create: [
                { title: 'Lesson 1', orderIndex: 1, isPublished: true, contentType: 'VIDEO' },
                { title: 'Lesson 2', orderIndex: 2, isPublished: true, contentType: 'VIDEO' },
              ],
            },
          },
        },
      },
      include: { modules: { include: { lessons: { orderBy: { orderIndex: 'asc' } } } } },
    });
    courseId = course.id;
    lesson1Id = course.modules[0].lessons[0].id;
    lesson2Id = course.modules[0].lessons[1].id;

    // 3 students, all ACTIVE enrollments.
    for (const sid of studentIds) {
      await prisma.user.create({
        data: {
          id: sid,
          username: `stu_${sid}`,
          email: `stu_${sid}@example.com`,
          passwordHash: 'x',
        },
      });
      await prisma.enrollment.create({
        data: { userId: sid, courseId, status: 'ACTIVE' },
      });
    }

    // Lesson engagement projection: 2 students completed lesson 1, 1 completed
    // lesson 2. views=0 so completionRate falls back to enrollments (=3).
    await prisma.lessonAnalytics.create({
      data: { lessonId: lesson1Id, views: 0, completions: 2, avgWatchTime: 300 },
    });
    await prisma.lessonAnalytics.create({
      data: { lessonId: lesson2Id, views: 0, completions: 1, avgWatchTime: 250 },
    });

    // Course progress views (1 student finished the whole course).
    await prisma.courseProgressView.create({
      data: { userId: studentIds[0], courseId, progressPercentage: 100, courseCompletedEmitted: true },
    });
    await prisma.courseProgressView.create({
      data: { userId: studentIds[1], courseId, progressPercentage: 50 },
    });

    // 2 reviews (4 and 5) + the rating summary projection (avg 4.5).
    await prisma.review.create({
      data: { userId: studentIds[0], courseId, rating: 4 },
    });
    await prisma.review.create({
      data: { userId: studentIds[1], courseId, rating: 5 },
    });
    await prisma.courseRatingSummary.create({
      data: { courseId, ratingAvg: 4.5, ratingCount: 2 },
    });

    // 2 CHARGE transactions: 5000 + 7000 = 12000 cents gross.
    await prisma.transaction.create({
      data: {
        userId: studentIds[0],
        courseId,
        amount: 5000,
        currency: 'usd',
        type: 'CHARGE',
        providerRef: `ch_${courseId}_1`,
      },
    });
    await prisma.transaction.create({
      data: {
        userId: studentIds[1],
        courseId,
        amount: 7000,
        currency: 'usd',
        type: 'CHARGE',
        providerRef: `ch_${courseId}_2`,
      },
    });
  }

  it('course summary: 3 enrollments, avg rating 4.5, gross = 12000', async () => {
    if (!enabled) return;

    const summaries = await analytics.getCourseSummaries(instructorBig);
    const summary = summaries.find((s) => s.courseId === courseId.toString());

    expect(summary).toBeDefined();
    expect(summary!.totalEnrollments).toBe(3);
    expect(summary!.activeEnrollments).toBe(3);
    expect(summary!.averageRating).toBe(4.5);
    expect(summary!.totalReviews).toBe(2);
    expect(summary!.grossRevenue).toBe(12000);
    // 1 of 3 completed the course -> 33.3%
    expect(summary!.completionRate).toBeCloseTo(33.3, 1);
  });

  it('lesson engagement: completion rates 66.7% / 33.3% and lesson 2 dropoff 50%', async () => {
    if (!enabled) return;

    const lessons = await analytics.getLessonEngagement(instructorBig, courseId);
    expect(lessons).toHaveLength(2);

    const [l1, l2] = lessons;
    // 2/3 and 1/3 (views=0 -> denominator is enrollments=3)
    expect(l1.completionRate).toBeCloseTo(66.7, 1);
    expect(l2.completionRate).toBeCloseTo(33.3, 1);

    // first lesson has no previous lesson
    expect(l1.dropoffRate).toBeNull();
    // 1 - (1/2) = 50%
    expect(l2.dropoffRate).toBeCloseTo(50, 1);
  });

  it('revenue breakdown: totalGross = sum of CHARGE transactions', async () => {
    if (!enabled) return;

    const revenue = await analytics.getRevenueBreakdown(instructorBig, courseId);

    expect(revenue.totalGross).toBe(12000);
    expect(revenue.totalRefunds).toBe(0);
    // monthly buckets aggregate up to the same gross total
    const monthlyGross = revenue.monthly.reduce((sum, m) => sum + m.grossRevenue, 0);
    expect(monthlyGross).toBe(12000);
  });

  it('enrolled students: returns the 3 enrolled students without leaking email', async () => {
    if (!enabled) return;

    const { students } = await analytics.getEnrolledStudents(instructorBig, courseId, undefined, 50);

    expect(students).toHaveLength(3);
    expect(JSON.stringify(students)).not.toContain('@example.com');
    const first = students.find((s) => s.userId === studentIds[0]);
    expect(first!.certificateEarned).toBe(false);
    expect(first!.progressPercentage).toBe(100);
  });
});
