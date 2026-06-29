import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { GlobalExceptionFilter } from '../src/common/http/filters/global-exception.filter';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { EnrollmentStatus } from '../src/enrollment/domain/enrollment-status';
import { ENROLLMENT_ACCESS_PORT } from '../src/enrollment/domain/repositories/tokens';
import { CoursePort } from '../src/enrollment/domain/ports/course.port';
import { IDEMPOTENCY_STORE } from '../src/courses/application/services/idempotency-store';
import { REVIEW_REPOSITORY } from '../src/reviews/domain/repositories/tokens';
import { ReviewEntity } from '../src/reviews/domain/entities/review.entity';
import { ReviewStatus } from '../src/reviews/domain/review-status';
import { CreateReviewUseCase } from '../src/reviews/application/use-cases/create-review.use-case';
import { UpdateReviewUseCase } from '../src/reviews/application/use-cases/update-review.use-case';
import { DeleteReviewUseCase } from '../src/reviews/application/use-cases/delete-review.use-case';
import { GetCourseReviewsUseCase } from '../src/reviews/application/use-cases/get-course-reviews.use-case';
import { FlagReviewUseCase } from '../src/reviews/application/use-cases/flag-review.use-case';
import { ReviewsController } from '../src/reviews/presentation/reviews.controller';

const CURRENT_USER = 'user-1';
const COURSE_ID = '101';

// e2e through the HTTP layer + global exception filter, with the JWT guard
// stubbed to a fixed user and the repository/ports mocked (fast, CI-portable).
describe('ReviewsController (e2e)', () => {
  let app: INestApplication;
  let reviewRepo: any;
  let enrollmentAccess: any;
  let coursePort: any;

  const makeReview = (overrides: Partial<Record<string, unknown>> = {}): ReviewEntity =>
    new ReviewEntity({
      id: 'review-1',
      userId: CURRENT_USER,
      courseId: BigInt(COURSE_ID),
      rating: 5,
      title: 'Great',
      body: 'Loved it',
      status: ReviewStatus.PUBLISHED,
      isDeleted: false,
      editedAt: null,
      version: 0,
      createdAt: new Date('2026-06-01'),
      updatedAt: new Date('2026-06-01'),
      ...(overrides as any),
    });

  beforeAll(async () => {
    reviewRepo = {
      runInTransaction: jest.fn((work: any) => work({})),
      findByUserAndCourseForUpdate: jest.fn().mockResolvedValue(null),
      findByIdForUpdate: jest.fn(),
      listByCourse: jest.fn(),
      save: jest.fn(async (e: ReviewEntity) => {
        e.id = e.id ?? 'review-1';
        return e;
      }),
    };
    enrollmentAccess = {
      getEnrollmentStatus: jest.fn().mockResolvedValue(EnrollmentStatus.ACTIVE),
      isEnrolled: jest.fn().mockResolvedValue(true),
    };
    coursePort = { exists: jest.fn().mockResolvedValue(true), isFree: jest.fn() };
    const idempotency = {
      begin: jest.fn().mockResolvedValue(true),
      get: jest.fn().mockResolvedValue(null),
      complete: jest.fn().mockResolvedValue(undefined),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [ReviewsController],
      providers: [
        CreateReviewUseCase,
        { provide: UpdateReviewUseCase, useValue: { execute: jest.fn() } },
        { provide: DeleteReviewUseCase, useValue: { execute: jest.fn() } },
        { provide: GetCourseReviewsUseCase, useValue: { execute: jest.fn() } },
        { provide: FlagReviewUseCase, useValue: { execute: jest.fn() } },
        { provide: REVIEW_REPOSITORY, useValue: reviewRepo },
        { provide: ENROLLMENT_ACCESS_PORT, useValue: enrollmentAccess },
        { provide: CoursePort, useValue: coursePort },
        { provide: IDEMPOTENCY_STORE, useValue: idempotency },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { sub: CURRENT_USER };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    reviewRepo.findByUserAndCourseForUpdate.mockResolvedValue(null);
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(EnrollmentStatus.ACTIVE);
  });

  describe('POST /courses/:courseId/reviews', () => {
    it('201 — enrolled user posts a review', async () => {
      const { body } = await request(app.getHttpServer())
        .post(`/courses/${COURSE_ID}/reviews`)
        .send({ rating: 5, title: 'Great', body: 'Loved it' })
        .expect(201);

      expect(body).toMatchObject({
        courseId: COURSE_ID,
        userId: CURRENT_USER,
        rating: 5,
        status: 'PUBLISHED',
      });
    });

    it('403 — unenrolled user is forbidden', async () => {
      enrollmentAccess.getEnrollmentStatus.mockResolvedValue(null);

      const { body } = await request(app.getHttpServer())
        .post(`/courses/${COURSE_ID}/reviews`)
        .send({ rating: 5 })
        .expect(403);

      expect(body.success).toBe(false);
      expect(body.error.code).toBe('FORBIDDEN');
    });

    it('409 — duplicate review for the same course', async () => {
      reviewRepo.findByUserAndCourseForUpdate.mockResolvedValue(makeReview());

      const { body } = await request(app.getHttpServer())
        .post(`/courses/${COURSE_ID}/reviews`)
        .send({ rating: 4 })
        .expect(409);

      expect(body.success).toBe(false);
      expect(body.error.code).toBe('CONFLICT');
    });

    it('400 — rejects an out-of-range rating', async () => {
      await request(app.getHttpServer())
        .post(`/courses/${COURSE_ID}/reviews`)
        .send({ rating: 6 })
        .expect(400);
    });
  });
});
