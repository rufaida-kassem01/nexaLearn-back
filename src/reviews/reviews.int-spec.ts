import { Test, TestingModule } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../app.module';
import { OutboxProcessorService } from '../events/outbox-processor.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReviewUseCase } from './application/use-cases/create-review.use-case';
import { FlagReviewUseCase } from './application/use-cases/flag-review.use-case';
import { ReviewFlagReason } from './domain/review-status';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';

const INSTRUCTOR_ID = 9001n;

describe('Reviews rating projection flow (integration)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let createReview: CreateReviewUseCase;
  let flagReview: FlagReviewUseCase;
  let outbox: OutboxProcessorService;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma migrate deploy', { stdio: 'inherit' });
  }, 120000);

  afterAll(async () => {
    if (moduleRef) await moduleRef.close();
    await stopTestContainers();
  });

  beforeEach(async () => {
    if (!enabled) return;
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    prisma = moduleRef.get(PrismaService);
    createReview = moduleRef.get(CreateReviewUseCase);
    flagReview = moduleRef.get(FlagReviewUseCase);
    outbox = moduleRef.get(OutboxProcessorService);
    await clean();
  });

  afterEach(async () => {
    if (!enabled) return;
    await clean();
    await moduleRef.close();
  });

  it('propagates a new review to CourseRatingSummary, Course.ratingAvg and the search index', async () => {
    if (!enabled) return;

    // Arrange: a published course already present in the search index.
    const course = await prisma.course.create({
      data: {
        instructorId: INSTRUCTOR_ID,
        title: `Rating Flow ${randomUUID()}`,
        language: 'en',
        level: 'BEGINNER',
        status: 'PUBLISHED',
        isFree: true,
        basePrice: 0,
      },
    });
    await prisma.courseSearchIndex.create({
      data: {
        courseId: course.id,
        title: course.title,
        instructorId: INSTRUCTOR_ID,
        level: 'BEGINNER',
        ratingAvg: null,
      },
    });

    // Two enrolled (ACTIVE) learners post reviews: 5 and 3 → expected avg 4.00.
    const userA = await createLearner();
    const userB = await createLearner();
    await activeEnrollment(userA, course.id);
    await activeEnrollment(userB, course.id);

    await createReview.execute({ userId: userA, courseId: course.id, rating: 5 });
    await createReview.execute({ userId: userB, courseId: course.id, rating: 3 });

    // Act: drain the outbox. Pass 1 recomputes the rating (emits courses.rating.updated);
    // pass 2 lets the search index react to it.
    await drainOutbox(4);

    // Assert
    const summary = await prisma.courseRatingSummary.findUnique({
      where: { courseId: course.id },
    });
    expect(summary).not.toBeNull();
    expect(Number(summary!.ratingAvg)).toBe(4);
    expect(summary!.ratingCount).toBe(2);

    const updatedCourse = await prisma.course.findUnique({ where: { id: course.id } });
    expect(Number(updatedCourse!.ratingAvg)).toBe(4);

    const index = await prisma.courseSearchIndex.findUnique({
      where: { courseId: course.id },
    });
    expect(Number(index!.ratingAvg)).toBe(4);
  }, 120000);

  it('persists a ReviewFlag once and ignores a repeat flag from the same reporter', async () => {
    if (!enabled) return;

    const course = await prisma.course.create({
      data: {
        instructorId: INSTRUCTOR_ID,
        title: `Flag Flow ${randomUUID()}`,
        language: 'en',
        level: 'BEGINNER',
        status: 'PUBLISHED',
        isFree: true,
        basePrice: 0,
      },
    });

    const author = await createLearner();
    const reporter = await createLearner();
    await activeEnrollment(author, course.id);

    const review = await createReview.execute({
      userId: author,
      courseId: course.id,
      rating: 2,
    });
    await drainOutbox(2); // settle the create/rating events

    // Same reporter flags the same review twice.
    await flagReview.execute({
      reviewId: review.id,
      reason: ReviewFlagReason.USER_REPORTED,
      reportedByUserId: reporter,
    });
    await flagReview.execute({
      reviewId: review.id,
      reason: ReviewFlagReason.USER_REPORTED,
      reportedByUserId: reporter,
    });
    await drainOutbox(4);

    // The unique([reviewId, reportedByUserId]) constraint collapses the duplicate.
    const flags = await prisma.reviewFlag.findMany({
      where: { reviewId: review.id },
    });
    expect(flags).toHaveLength(1);
    expect(flags[0].reportedByUserId).toBe(reporter);
    expect(flags[0].reason).toBe(ReviewFlagReason.USER_REPORTED);

    // The review itself reflects the moderation transition.
    const flagged = await prisma.review.findUnique({ where: { id: review.id } });
    expect(flagged!.status).toBe('FLAGGED');
  }, 120000);

  async function createLearner(): Promise<string> {
    const suffix = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        username: `learner-${suffix}`,
        email: `learner-${suffix}@example.com`,
        passwordHash: 'x',
      },
    });
    return user.id;
  }

  async function activeEnrollment(userId: string, courseId: bigint): Promise<void> {
    await prisma.enrollment.create({
      data: {
        id: randomUUID(),
        userId,
        courseId,
        status: 'ACTIVE',
        activatedAt: new Date(),
      },
    });
  }

  async function drainOutbox(passes: number): Promise<void> {
    for (let i = 0; i < passes; i++) {
      await outbox.tick();
    }
  }

  async function clean() {
    await prisma.projectionEventLedger.deleteMany();
    await prisma.processedEvent.deleteMany();
    await prisma.outboxEvent.deleteMany();
    await prisma.reviewFlag.deleteMany();
    await prisma.review.deleteMany();
    await prisma.courseRatingSummary.deleteMany();
    await prisma.courseSearchIndex.deleteMany();
    await prisma.enrollment.deleteMany();
    await prisma.course.deleteMany();
    await prisma.user.deleteMany();
  }
});
