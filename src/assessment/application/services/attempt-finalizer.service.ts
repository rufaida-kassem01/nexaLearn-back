import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { QuestionType } from '../../domain/question-type';
import { GradingStatus } from '../../domain/grading-status';
import { QuizAttemptStatus } from '../../domain/quiz-attempt-status';
import {
  QuizAttemptFailedEvent,
  QuizAttemptPassedEvent,
  ShortAnswerGradeRequestedEvent,
} from '../../domain/events/assessment.events';
import type { QuizAttemptRepository } from '../../domain/repositories/quiz-attempt.repository';
import { QUIZ_ATTEMPT_REPOSITORY } from '../../domain/repositories/tokens';
import { GradeResult } from '../../domain/grade-result';
import { QuizGradingService, calculateGradeFromStoredAnswers } from './quiz-grading.service';
import { LessonCourseResolver } from './lesson-course.resolver';

type OutboxEventShape = { id: string; eventName: string; [k: string]: unknown };

export interface PendingAnswerInfo {
  answerId: string;
  questionId: bigint;
  questionText: string;
  textAnswer: string;
}

export interface FinalizeResult {
  result: GradeResult;
  pendingAnswers: PendingAnswerInfo[];
}

@Injectable()
export class AttemptFinalizerService {
  constructor(
    @Inject(QUIZ_ATTEMPT_REPOSITORY) private readonly attempts: QuizAttemptRepository,
    private readonly grading: QuizGradingService,
    private readonly lessonCourse: LessonCourseResolver,
    private readonly outbox: OutboxPublisher,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Grades MCQ/TRUE_FALSE synchronously, stamps SHORT_ANSWER as PENDING, and
   * persists the attempt. SHORT_ANSWER answers are dispatched to the AI pipeline
   * for async grading via the transactional outbox (durable + retried), so the
   * grade requests survive a pipeline outage. If there are no pending answers,
   * transitions to GRADED and emits the passed/failed event.
   */
  async finalize(attempt: QuizAttemptEntity, quiz: QuizEntity): Promise<FinalizeResult> {
    attempt.submit();
    const result = this.grading.grade(quiz, attempt);

    const pendingAnswers = this.stampGradingStatuses(attempt, quiz, result);

    if (!attempt.hasPendingGrading()) {
      attempt.applyGradeResult(result);
    }

    const courseId = await this.lessonCourse.resolveCourseId(quiz.lessonId);

    const resolvedPending = await this.prisma.$transaction(async (tx) => {
      // `save` reloads the aggregate, so the returned answers carry the
      // DB-generated ids that freshly-created in-memory answers lack.
      const saved = await this.attempts.save(attempt, tx);
      const answerIdByQuestion = new Map(
        saved.answers.map((a) => [a.questionId.toString(), a.id]),
      );

      const pending = pendingAnswers.map((pa) => ({
        ...pa,
        answerId: answerIdByQuestion.get(pa.questionId.toString()) ?? pa.answerId,
      }));

      // Dispatch each SHORT_ANSWER to the pipeline via the outbox (atomic with
      // the attempt persistence). The AiAttemptGradeDispatchHandler POSTs it.
      for (const pa of pending) {
        const event = new ShortAnswerGradeRequestedEvent({
          answerId: pa.answerId,
          questionId: pa.questionId.toString(),
          questionText: pa.questionText,
          textAnswer: pa.textAnswer,
        });
        await this.outbox.publish(tx, event as unknown as OutboxEventShape);
      }

      if (
        attempt.status === QuizAttemptStatus.GRADED &&
        !attempt.hasPendingGrading()
      ) {
        const completedBefore = await this.attempts.countAttemptsByUserAndQuiz(
          attempt.userId,
          attempt.quizId,
        );
        const attemptsRemaining =
          quiz.maxAttempts == null
            ? null
            : Math.max(0, quiz.maxAttempts - (completedBefore + 1));

        const event = result.isPassed
          ? new QuizAttemptPassedEvent({
              attemptId: attempt.id,
              quizId: attempt.quizId.toString(),
              lessonId: quiz.lessonId.toString(),
              courseId: (courseId ?? BigInt(0)).toString(),
              userId: attempt.userId,
              score: attempt.score,
            })
          : new QuizAttemptFailedEvent({
              attemptId: attempt.id,
              quizId: attempt.quizId.toString(),
              userId: attempt.userId,
              score: attempt.score,
              passingScore: quiz.passingScore,
              attemptsRemaining,
            });

        await this.outbox.publish(tx, event as unknown as OutboxEventShape);
      }

      return pending;
    });

    return { result, pendingAnswers: resolvedPending };
  }

  /**
   * Finalizes after all async SHORT_ANSWER callbacks have arrived.
   * Calculates final score from stored isCorrect values, transitions to GRADED,
   * and emits the passed/failed event. Runs inside the caller's transaction when
   * one is provided, so it stays atomic with the callback's idempotency claim.
   */
  async finalizeAfterCallback(
    attempt: QuizAttemptEntity,
    quiz: QuizEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<GradeResult> {
    const result = calculateGradeFromStoredAnswers(quiz, attempt);
    attempt.applyGradeResult(result);

    const courseId = await this.lessonCourse.resolveCourseId(quiz.lessonId);

    const run = async (t: Prisma.TransactionClient) => {
      await this.attempts.save(attempt, t);

      const completedBefore = await this.attempts.countAttemptsByUserAndQuiz(
        attempt.userId,
        attempt.quizId,
      );
      const attemptsRemaining =
        quiz.maxAttempts == null
          ? null
          : Math.max(0, quiz.maxAttempts - (completedBefore + 1));

      const event = result.isPassed
        ? new QuizAttemptPassedEvent({
            attemptId: attempt.id,
            quizId: attempt.quizId.toString(),
            lessonId: quiz.lessonId.toString(),
            courseId: (courseId ?? BigInt(0)).toString(),
            userId: attempt.userId,
            score: attempt.score,
          })
        : new QuizAttemptFailedEvent({
            attemptId: attempt.id,
            quizId: attempt.quizId.toString(),
            userId: attempt.userId,
            score: attempt.score,
            passingScore: quiz.passingScore,
            attemptsRemaining,
          });

      await this.outbox.publish(t, event as unknown as OutboxEventShape);
    };

    if (tx) {
      await run(tx);
    } else {
      await this.prisma.$transaction(run);
    }

    return result;
  }

  private stampGradingStatuses(
    attempt: QuizAttemptEntity,
    quiz: QuizEntity,
    result: GradeResult,
  ): PendingAnswerInfo[] {
    const questions = quiz.getQuestions();
    const questionById = new Map(questions.map((q) => [q.id!.toString(), q]));

    const pending: PendingAnswerInfo[] = [];

    for (const answer of attempt.answers) {
      const question = questionById.get(answer.questionId.toString());

      if (question?.type === QuestionType.SHORT_ANSWER) {
        answer.gradingStatus = GradingStatus.PENDING;
        pending.push({
          answerId: answer.id!,
          questionId: answer.questionId,
          questionText: question.questionText,
          textAnswer: answer.textAnswer ?? '',
        });
      } else {
        answer.gradingStatus = GradingStatus.COMPLETED;
      }
    }

    return pending;
  }
}
