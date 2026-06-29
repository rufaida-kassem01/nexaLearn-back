import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ReviewRepository } from '../../domain/repositories/review.repository';
import { REVIEW_REPOSITORY } from '../../domain/repositories/tokens';

@Injectable()
export class DeleteReviewUseCase {
  constructor(
    @Inject(REVIEW_REPOSITORY)
    private readonly reviews: ReviewRepository,
  ) {}

  async execute(input: { requesterId: string; reviewId: string }): Promise<void> {
    await this.reviews.runInTransaction(async (tx) => {
      const review = await this.reviews.findByIdForUpdate(input.reviewId, tx);
      if (!review) {
        throw new NotFoundException('Review not found.');
      }
      review.softDelete({ requesterId: input.requesterId });
      await this.reviews.save(review, tx);
    });
  }
}
