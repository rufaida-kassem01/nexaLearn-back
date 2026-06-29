import { Prisma } from '@prisma/client';
import { QuizAttemptEntity } from '../entities/quiz-attempt.entity';

/**
 * Persistence port for the QuizAttempt runtime aggregate (attempt + answers).
 * `create`/`save` accept an optional transaction client so a use-case can grade,
 * persist, and publish events atomically (mirrors the reviews repository).
 */
export interface QuizAttemptRepository {
  create(attempt: QuizAttemptEntity, tx?: Prisma.TransactionClient): Promise<QuizAttemptEntity>;
  findById(id: string, tx?: Prisma.TransactionClient): Promise<QuizAttemptEntity | null>;
  findByUserAndQuiz(userId: string, quizId: bigint): Promise<QuizAttemptEntity[]>;
  findInProgressByUser(userId: string, quizId: bigint): Promise<QuizAttemptEntity | null>;
  /** Counts attempts that consume a retry: SUBMITTED or GRADED (not IN_PROGRESS/ABANDONED). */
  countAttemptsByUserAndQuiz(userId: string, quizId: bigint): Promise<number>;
  save(attempt: QuizAttemptEntity, tx?: Prisma.TransactionClient): Promise<QuizAttemptEntity>;
  /** IN_PROGRESS attempts whose expiresAt is before `cutoff` (auto-submit job). */
  findTimedOut(cutoff: Date): Promise<QuizAttemptEntity[]>;
}
