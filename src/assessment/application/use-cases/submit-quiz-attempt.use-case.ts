import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  QuizAttemptExpiredException,
  QuizAttemptNotFoundException,
  QuizAttemptNotInProgressException,
  QuizAttemptNotOwnedException,
  QuizNotFoundException,
} from '../../domain/exceptions/assessment.exceptions';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import type { QuizAttemptRepository } from '../../domain/repositories/quiz-attempt.repository';
import { QUIZ_ATTEMPT_REPOSITORY, QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { AttemptFinalizerService } from '../services/attempt-finalizer.service';
import { AttemptResultDto, toAttemptResult } from '../../presentation/dtos/quiz-response.dtos';

const GRACE_MS = 30_000;

export interface SubmitAnswerInput {
  questionId: string;
  selectedOptionId?: string | null;
  textAnswer?: string | null;
}

export interface SubmitQuizAttemptInput {
  attemptId: string;
  userId: string;
  answers: SubmitAnswerInput[];
}

@Injectable()
export class SubmitQuizAttemptUseCase {
  constructor(
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    @Inject(QUIZ_ATTEMPT_REPOSITORY) private readonly attempts: QuizAttemptRepository,
    private readonly finalizer: AttemptFinalizerService,
  ) {}

  async execute(input: SubmitQuizAttemptInput): Promise<AttemptResultDto> {
    const attempt = await this.attempts.findById(input.attemptId);
    if (!attempt) {
      throw new QuizAttemptNotFoundException(input.attemptId);
    }
    if (attempt.userId !== input.userId) {
      throw new QuizAttemptNotOwnedException(input.attemptId);
    }
    if (!attempt.isInProgress()) {
      throw new QuizAttemptNotInProgressException(input.attemptId, attempt.status);
    }

    if (
      attempt.expiresAt != null &&
      Date.now() > attempt.expiresAt.getTime() + GRACE_MS
    ) {
      throw new QuizAttemptExpiredException(input.attemptId);
    }

    const quiz = await this.quizzes.findById(attempt.quizId);
    if (!quiz) {
      throw new QuizNotFoundException({ quizId: attempt.quizId });
    }

    for (const answer of input.answers) {
      attempt.recordAnswer(
        this.toBigInt(answer.questionId, 'questionId'),
        answer.selectedOptionId
          ? this.toBigInt(answer.selectedOptionId, 'selectedOptionId')
          : null,
        answer.textAnswer ?? null,
      );
    }

    // SHORT_ANSWER answers are dispatched to the AI pipeline durably via the
    // transactional outbox inside finalize() — no inline HTTP call here.
    await this.finalizer.finalize(attempt, quiz);

    return toAttemptResult(attempt, quiz);
  }

  private toBigInt(value: string, field: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${field} must be a numeric string.`);
    }
    return BigInt(value);
  }
}
