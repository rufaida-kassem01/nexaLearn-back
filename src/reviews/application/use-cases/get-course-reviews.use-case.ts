import { Inject, Injectable } from '@nestjs/common';
import type { ReviewRepository } from '../../domain/repositories/review.repository';
import { REVIEW_REPOSITORY } from '../../domain/repositories/tokens';
import { toReviewResult, ReviewResult } from './review-result';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export type GetCourseReviewsResult = {
  items: ReviewResult[];
  total: number;
  page: number;
  pageSize: number;
};

@Injectable()
export class GetCourseReviewsUseCase {
  constructor(
    @Inject(REVIEW_REPOSITORY)
    private readonly reviews: ReviewRepository,
  ) {}

  async execute(input: {
    courseId: bigint;
    page?: number;
    pageSize?: number;
  }): Promise<GetCourseReviewsResult> {
    const page = Math.max(1, Math.floor(input.page ?? 1));
    const pageSize = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, Math.floor(input.pageSize ?? DEFAULT_PAGE_SIZE)),
    );

    const { items, total } = await this.reviews.listByCourse(input.courseId, {
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    return {
      items: items.map(toReviewResult),
      total,
      page,
      pageSize,
    };
  }
}
