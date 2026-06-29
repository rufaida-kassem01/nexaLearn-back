import { Injectable } from '@nestjs/common';
import { Prisma, QuizAttemptStatus as PrismaAttemptStatus, GradingStatus as PrismaGradingStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { AttemptAnswerEntity } from '../../domain/entities/attempt-answer.entity';
import { GradingStatus as DomainGradingStatus } from '../../domain/grading-status';
import { QuizAttemptStatus } from '../../domain/quiz-attempt-status';
import type { QuizAttemptRepository } from '../../domain/repositories/quiz-attempt.repository';

type AnswerRow = {
  id: string;
  attemptId: string;
  questionId: bigint;
  selectedOptionId: bigint | null;
  textAnswer: string | null;
  isCorrect: boolean | null;
  gradingStatus: PrismaGradingStatus;
};
type AttemptRow = {
  id: string;
  quizId: bigint;
  userId: string;
  status: PrismaAttemptStatus;
  score: number;
  isPassed: boolean;
  startedAt: Date;
  completedAt: Date | null;
  expiresAt: Date | null;
  answers: AnswerRow[];
};

@Injectable()
export class PrismaQuizAttemptRepository implements QuizAttemptRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    attempt: QuizAttemptEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<QuizAttemptEntity> {
    const db = tx ?? this.prisma;
    const created = await db.quizAttempt.create({
      data: {
        id: attempt.id,
        quizId: attempt.quizId,
        userId: attempt.userId,
        status: attempt.status as unknown as PrismaAttemptStatus,
        score: attempt.score,
        isPassed: attempt.isPassed,
        startedAt: attempt.startedAt,
        completedAt: attempt.completedAt,
        expiresAt: attempt.expiresAt,
      answers: {
        create: attempt.answers.map((a) => ({
          questionId: a.questionId,
          selectedOptionId: a.selectedOptionId,
          textAnswer: a.textAnswer,
          isCorrect: a.isCorrect,
          gradingStatus: a.gradingStatus as unknown as PrismaGradingStatus,
        })),
      },
      },
      include: { answers: true },
    });
    return this.toEntity(created as AttemptRow);
  }

  async findById(id: string, tx?: Prisma.TransactionClient): Promise<QuizAttemptEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.quizAttempt.findUnique({
      where: { id },
      include: { answers: true },
    });
    return row ? this.toEntity(row as AttemptRow) : null;
  }

  async findByUserAndQuiz(userId: string, quizId: bigint): Promise<QuizAttemptEntity[]> {
    const rows = await this.prisma.quizAttempt.findMany({
      where: { userId, quizId },
      orderBy: { startedAt: 'desc' },
      include: { answers: true },
    });
    return rows.map((r) => this.toEntity(r as AttemptRow));
  }

  async findInProgressByUser(
    userId: string,
    quizId: bigint,
  ): Promise<QuizAttemptEntity | null> {
    const row = await this.prisma.quizAttempt.findFirst({
      where: { userId, quizId, status: PrismaAttemptStatus.IN_PROGRESS },
      include: { answers: true },
    });
    return row ? this.toEntity(row as AttemptRow) : null;
  }

  async countAttemptsByUserAndQuiz(userId: string, quizId: bigint): Promise<number> {
    return this.prisma.quizAttempt.count({
      where: {
        userId,
        quizId,
        status: { in: [PrismaAttemptStatus.SUBMITTED, PrismaAttemptStatus.GRADED] },
      },
    });
  }

  async findTimedOut(cutoff: Date): Promise<QuizAttemptEntity[]> {
    const rows = await this.prisma.quizAttempt.findMany({
      where: {
        status: PrismaAttemptStatus.IN_PROGRESS,
        expiresAt: { not: null, lt: cutoff },
      },
      include: { answers: true },
    });
    return rows.map((r) => this.toEntity(r as AttemptRow));
  }

  /**
   * Updates the attempt scalars and upserts each answer by (attemptId, questionId).
   * Answers are never deleted here — submit/auto-submit only add and grade.
   */
  async save(
    attempt: QuizAttemptEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<QuizAttemptEntity> {
    const run = async (db: Prisma.TransactionClient) => {
      await db.quizAttempt.update({
        where: { id: attempt.id },
        data: {
          status: attempt.status as unknown as PrismaAttemptStatus,
          score: attempt.score,
          isPassed: attempt.isPassed,
          completedAt: attempt.completedAt,
        },
      });

      for (const answer of attempt.answers) {
        await db.attemptAnswer.upsert({
          where: {
            attemptId_questionId: {
              attemptId: attempt.id,
              questionId: answer.questionId,
            },
          },
          create: {
            attemptId: attempt.id,
            questionId: answer.questionId,
            selectedOptionId: answer.selectedOptionId,
            textAnswer: answer.textAnswer,
            isCorrect: answer.isCorrect,
            gradingStatus: answer.gradingStatus as unknown as PrismaGradingStatus,
          },
          update: {
            selectedOptionId: answer.selectedOptionId,
            textAnswer: answer.textAnswer,
            isCorrect: answer.isCorrect,
            gradingStatus: answer.gradingStatus as unknown as PrismaGradingStatus,
          },
        });
      }
    };

    if (tx) {
      await run(tx);
    } else {
      await this.prisma.$transaction(run);
    }

    const reloaded = await this.findById(attempt.id, tx);
    return reloaded!;
  }

  private toEntity(row: AttemptRow): QuizAttemptEntity {
    return new QuizAttemptEntity({
      id: row.id,
      quizId: row.quizId,
      userId: row.userId,
      status: row.status as unknown as QuizAttemptStatus,
      score: row.score,
      isPassed: row.isPassed,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      expiresAt: row.expiresAt,
      answers: row.answers.map(
        (a) =>
          new AttemptAnswerEntity({
            id: a.id,
            attemptId: a.attemptId,
            questionId: a.questionId,
            selectedOptionId: a.selectedOptionId,
            textAnswer: a.textAnswer,
            isCorrect: a.isCorrect,
            gradingStatus: a.gradingStatus as unknown as DomainGradingStatus,
          }),
      ),
    });
  }
}
