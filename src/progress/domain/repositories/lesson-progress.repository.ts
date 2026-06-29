import { Prisma } from '@prisma/client';
import { LessonProgressEntity } from '../entities/lesson-progress.entity';

export interface LessonProgressRepository {
  runInTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>;

  findByUserAndLesson(
    userId: string,
    lessonId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<LessonProgressEntity | null>;

  /**
   * Same as findByUserAndLesson, but acquires a row lock when present.
   * Used to guarantee single completion event emission under concurrency.
   */
  findByUserAndLessonForUpdate(
    userId: string,
    lessonId: bigint,
    tx: Prisma.TransactionClient,
  ): Promise<LessonProgressEntity | null>;

  save(progress: LessonProgressEntity, tx: Prisma.TransactionClient): Promise<LessonProgressEntity>;
}

