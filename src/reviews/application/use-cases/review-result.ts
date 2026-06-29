import { ReviewEntity } from '../../domain/entities/review.entity';

export type ReviewResult = {
  id: string;
  userId: string;
  courseId: string;
  rating: number;
  title: string | null;
  body: string | null;
  status: string;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toReviewResult(review: ReviewEntity): ReviewResult {
  return {
    id: review.id!,
    userId: review.userId,
    courseId: review.courseId.toString(),
    rating: review.rating,
    title: review.title,
    body: review.body,
    status: review.status,
    editedAt: review.editedAt?.toISOString() ?? null,
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
  };
}
