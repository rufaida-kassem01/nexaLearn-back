import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ReviewFlagReason } from '../../domain/review-status';
import type { ReviewRepository } from '../../domain/repositories/review.repository';
import { REVIEW_REPOSITORY } from '../../domain/repositories/tokens';
import { ReviewResult, toReviewResult } from './review-result';

@Injectable()
export class FlagReviewUseCase {
  constructor(
    @Inject(REVIEW_REPOSITORY)
    private readonly reviews: ReviewRepository,
  ) {}

  async execute(input: {
    reviewId: string;
    reason: ReviewFlagReason;
    reportedByUserId: string | null;
  }): Promise<ReviewResult> {
    const saved = await this.reviews.runInTransaction(async (tx) => {
      const review = await this.reviews.findByIdForUpdate(input.reviewId, tx);
      if (!review || review.isDeleted) {
        throw new NotFoundException('Review not found.');
      }
      review.flag({
        reason: input.reason,
        reportedByUserId: input.reportedByUserId,
      });
      return this.reviews.save(review, tx);
    });
    return toReviewResult(saved);
  }
}
