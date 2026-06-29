import { Prisma } from '@prisma/client';
import { ReviewEntity } from '../entities/review.entity';

export interface ReviewListResult {
  items: ReviewEntity[];
  total: number;
}

export interface ReviewRepository {
  runInTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>;

  findByUserAndCourse(
    userId: string,
    courseId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<ReviewEntity | null>;

  /** Same as findByUserAndCourse but acquires a row lock when present. */
  findByUserAndCourseForUpdate(
    userId: string,
    courseId: bigint,
    tx: Prisma.TransactionClient,
  ): Promise<ReviewEntity | null>;

  findById(id: string, tx?: Prisma.TransactionClient): Promise<ReviewEntity | null>;

  findByIdForUpdate(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<ReviewEntity | null>;

  /** Paginated, visible reviews for a course (newest first). */
  listByCourse(
    courseId: bigint,
    pagination: { skip: number; take: number },
  ): Promise<ReviewListResult>;

  save(review: ReviewEntity, tx: Prisma.TransactionClient): Promise<ReviewEntity>;
}
