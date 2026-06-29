import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { ReviewEntity } from '../../domain/entities/review.entity';
import { ReviewStatus } from '../../domain/review-status';
import { DuplicateReviewException } from '../../domain/exceptions/review.exceptions';
import { CreateReviewUseCase } from './create-review.use-case';

const COURSE_ID = 101n;
const USER_ID = 'user-1';

const makeReview = (overrides: Partial<Record<string, unknown>> = {}): ReviewEntity =>
  new ReviewEntity({
    id: 'review-1',
    userId: USER_ID,
    courseId: COURSE_ID,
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

describe('CreateReviewUseCase', () => {
  let useCase: CreateReviewUseCase;
  let reviews: any;
  let enrollmentAccess: any;
  let coursePort: any;
  let idempotency: any;

  beforeEach(() => {
    reviews = {
      runInTransaction: jest.fn((work: any) => work({} as Prisma.TransactionClient)),
      findByUserAndCourseForUpdate: jest.fn().mockResolvedValue(null),
      save: jest.fn(),
    };
    enrollmentAccess = {
      getEnrollmentStatus: jest.fn().mockResolvedValue(EnrollmentStatus.ACTIVE),
    };
    coursePort = { exists: jest.fn().mockResolvedValue(true) };
    idempotency = {
      begin: jest.fn().mockResolvedValue(true),
      get: jest.fn().mockResolvedValue(null),
      complete: jest.fn().mockResolvedValue(undefined),
    };

    useCase = new CreateReviewUseCase(
      reviews,
      enrollmentAccess,
      coursePort,
      idempotency,
    );
  });

  describe('happy path', () => {
    it('creates a review for an enrolled (ACTIVE) user and returns the result', async () => {
      reviews.save.mockImplementation(async (entity: ReviewEntity) => {
        entity.id = 'review-1';
        return entity;
      });

      const result = await useCase.execute({
        userId: USER_ID,
        courseId: COURSE_ID,
        rating: 5,
        title: 'Great',
        body: 'Loved it',
      });

      expect(result).toMatchObject({
        id: 'review-1',
        userId: USER_ID,
        courseId: '101',
        rating: 5,
        status: ReviewStatus.PUBLISHED,
      });
      expect(reviews.save).toHaveBeenCalledTimes(1);
      // The persisted entity carries the ReviewCreated domain event.
      const savedEntity: ReviewEntity = reviews.save.mock.calls[0][0];
      expect(savedEntity.pullDomainEvents().map((e) => e.eventName)).toContain(
        'reviews.review.created',
      );
    });
  });

  describe('ineligible user', () => {
    it('rejects an unenrolled user (null status) with Forbidden and never saves', async () => {
      enrollmentAccess.getEnrollmentStatus.mockResolvedValue(null);

      await expect(
        useCase.execute({ userId: USER_ID, courseId: COURSE_ID, rating: 4 }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(reviews.save).not.toHaveBeenCalled();
    });

    it.each([
      EnrollmentStatus.PENDING,
      EnrollmentStatus.CANCELLED,
      EnrollmentStatus.REFUNDED,
    ])('rejects %s enrollment with Forbidden', async (status) => {
      enrollmentAccess.getEnrollmentStatus.mockResolvedValue(status);

      await expect(
        useCase.execute({ userId: USER_ID, courseId: COURSE_ID, rating: 4 }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(reviews.save).not.toHaveBeenCalled();
    });
  });

  describe('duplicate review', () => {
    it('throws DuplicateReviewException when a live review already exists', async () => {
      reviews.findByUserAndCourseForUpdate.mockResolvedValue(makeReview());

      await expect(
        useCase.execute({ userId: USER_ID, courseId: COURSE_ID, rating: 3 }),
      ).rejects.toBeInstanceOf(DuplicateReviewException);
      expect(reviews.save).not.toHaveBeenCalled();
    });

    it('reopens (does not 409) a previously soft-deleted review', async () => {
      reviews.findByUserAndCourseForUpdate.mockResolvedValue(
        makeReview({ isDeleted: true }),
      );
      reviews.save.mockImplementation(async (e: ReviewEntity) => e);

      const result = await useCase.execute({
        userId: USER_ID,
        courseId: COURSE_ID,
        rating: 2,
        title: 'Second take',
      });

      expect(result.rating).toBe(2);
      const saved: ReviewEntity = reviews.save.mock.calls[0][0];
      expect(saved.isDeleted).toBe(false);
      expect(saved.pullDomainEvents().map((e) => e.eventName)).toContain(
        'reviews.review.created',
      );
    });

    it('translates a unique-constraint race into DuplicateReviewException', async () => {
      reviews.findByUserAndCourseForUpdate
        .mockResolvedValueOnce(null) // first check: no existing
        .mockResolvedValueOnce(makeReview()); // reload after P2002: live review
      reviews.save.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: '6',
        }),
      );

      await expect(
        useCase.execute({ userId: USER_ID, courseId: COURSE_ID, rating: 5 }),
      ).rejects.toBeInstanceOf(DuplicateReviewException);
    });
  });

  describe('course existence', () => {
    it('throws when the course does not exist', async () => {
      coursePort.exists.mockResolvedValue(false);

      await expect(
        useCase.execute({ userId: USER_ID, courseId: COURSE_ID, rating: 5 }),
      ).rejects.toThrow('Course not found.');
    });
  });

  describe('idempotency replay', () => {
    it('returns the cached result without re-saving when the key was already used', async () => {
      const cached = { id: 'review-1', rating: 5 } as any;
      idempotency.begin.mockResolvedValue(false);
      idempotency.get.mockResolvedValue(cached);

      const result = await useCase.execute({
        userId: USER_ID,
        courseId: COURSE_ID,
        rating: 5,
        idempotencyKey: 'idem-1',
      });

      expect(result).toBe(cached);
      expect(reviews.save).not.toHaveBeenCalled();
    });
  });
});
