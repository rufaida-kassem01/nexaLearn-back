import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ReviewRepository } from '../../domain/repositories/review.repository';
import { REVIEW_REPOSITORY } from '../../domain/repositories/tokens';
import { ReviewResult, toReviewResult } from './review-result';

@Injectable()
export class UpdateReviewUseCase {
  constructor(
    @Inject(REVIEW_REPOSITORY)
    private readonly reviews: ReviewRepository,
  ) {}

  async execute(input: {
    requesterId: string;
    reviewId: string;
    rating?: number;
    title?: string | null;
    body?: string | null;
  }): Promise<ReviewResult> {
    const saved = await this.reviews.runInTransaction(async (tx) => {
      const review = await this.reviews.findByIdForUpdate(input.reviewId, tx);
      if (!review || review.isDeleted) {
        throw new NotFoundException('Review not found.');
      }
      review.edit({
        requesterId: input.requesterId,
        rating: input.rating,
        title: input.title,
        body: input.body,
      });
      return this.reviews.save(review, tx);
    });
    return toReviewResult(saved);
  }
}
