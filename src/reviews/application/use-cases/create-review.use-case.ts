import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CoursePort } from '../../../enrollment/domain/ports/course.port';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { IDEMPOTENCY_STORE } from '../../../courses/application/services/idempotency-store';
import type { IdempotencyStore } from '../../../courses/application/services/idempotency-store';
import { ReviewEntity } from '../../domain/entities/review.entity';
import { checkReviewEligibility } from '../../domain/services/review-eligibility.service';
import { DuplicateReviewException } from '../../domain/exceptions/review.exceptions';
import type { ReviewRepository } from '../../domain/repositories/review.repository';
import { REVIEW_REPOSITORY } from '../../domain/repositories/tokens';
import { ReviewResult, toReviewResult } from './review-result';

const IDEMPOTENCY_TTL_SECONDS = 60 * 30;
const IDEMPOTENCY_WAIT_ATTEMPTS = 5;
const IDEMPOTENCY_WAIT_MS = 20;

@Injectable()
export class CreateReviewUseCase {
  constructor(
    @Inject(REVIEW_REPOSITORY)
    private readonly reviews: ReviewRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
    private readonly coursePort: CoursePort,
    @Inject(IDEMPOTENCY_STORE)
    private readonly idempotency: IdempotencyStore,
  ) {}

  async execute(input: {
    userId: string;
    courseId: bigint;
    rating: number;
    title?: string | null;
    body?: string | null;
    idempotencyKey?: string | null;
  }): Promise<ReviewResult> {
    const idempotencyKey = input.idempotencyKey
      ? `reviews:create:${input.userId}:${input.courseId.toString()}:${input.idempotencyKey}`
      : null;

    if (idempotencyKey) {
      const acquired = await this.idempotency.begin(idempotencyKey, IDEMPOTENCY_TTL_SECONDS);
      if (!acquired) {
        for (let i = 0; i < IDEMPOTENCY_WAIT_ATTEMPTS; i++) {
          const cached = await this.idempotency.get<ReviewResult>(idempotencyKey);
          if (cached) return cached;
          await new Promise((r) => setTimeout(r, IDEMPOTENCY_WAIT_MS));
        }
        const cached = await this.idempotency.get<ReviewResult>(idempotencyKey);
        if (cached) return cached;
      }
    }

    if (!(await this.coursePort.exists(input.courseId))) {
      throw new NotFoundException('Course not found.');
    }

    const status = await this.enrollmentAccess.getEnrollmentStatus(
      input.userId,
      input.courseId,
    );
    const eligibility = checkReviewEligibility(status);
    if (!eligibility.allowed) {
      throw new ForbiddenException(
        eligibility.reason === 'NOT_ENROLLED'
          ? 'You must be enrolled in this course to review it.'
          : 'Only learners with an active enrollment can review this course.',
      );
    }

    const saved = await this.reviews.runInTransaction(async (tx) => {
      const existing = await this.reviews.findByUserAndCourseForUpdate(
        input.userId,
        input.courseId,
        tx,
      );
      if (existing) {
        return this.createOrReopen(existing, input, tx);
      }

      const review = ReviewEntity.create({
        userId: input.userId,
        courseId: input.courseId,
        rating: input.rating,
        title: input.title ?? null,
        body: input.body ?? null,
      });
      try {
        return await this.reviews.save(review, tx);
      } catch (err) {
        // Lost a concurrent create race → reload and re-evaluate as duplicate.
        if (this.isUniqueViolation(err)) {
          const winner = await this.reviews.findByUserAndCourseForUpdate(
            input.userId,
            input.courseId,
            tx,
          );
          if (winner) return this.createOrReopen(winner, input, tx);
        }
        throw err;
      }
    });

    const result = toReviewResult(saved);
    if (idempotencyKey) {
      await this.idempotency.complete(idempotencyKey, result, IDEMPOTENCY_TTL_SECONDS);
    }
    return result;
  }

  /**
   * A live review for this (user, course) is a conflict — editing goes through
   * UpdateReview. A previously author-deleted review is reopened as a fresh one.
   */
  private async createOrReopen(
    existing: ReviewEntity,
    input: { userId: string; courseId: bigint; rating: number; title?: string | null; body?: string | null },
    tx: Prisma.TransactionClient,
  ): Promise<ReviewEntity> {
    if (!existing.isDeleted) {
      throw new DuplicateReviewException(input.userId, input.courseId);
    }
    existing.reopen({ requesterId: input.userId });
    existing.edit({
      requesterId: input.userId,
      rating: input.rating,
      title: input.title ?? null,
      body: input.body ?? null,
    });
    return this.reviews.save(existing, tx);
  }

  private isUniqueViolation(err: unknown): boolean {
    return (
      err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
    );
  }
}
