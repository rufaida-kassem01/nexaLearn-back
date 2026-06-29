import { Inject, Injectable } from '@nestjs/common';
import { QuizNotFoundException } from '../../domain/exceptions/assessment.exceptions';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import type { QuizAttemptRepository } from '../../domain/repositories/quiz-attempt.repository';
import { QUIZ_ATTEMPT_REPOSITORY, QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { AttemptSummaryDto, toAttemptSummary } from '../../presentation/dtos/quiz-response.dtos';

/** The caller's own attempt history for the quiz on a lesson. */
@Injectable()
export class ListMyAttemptsUseCase {
  constructor(
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    @Inject(QUIZ_ATTEMPT_REPOSITORY) private readonly attempts: QuizAttemptRepository,
  ) {}

  async execute(input: { lessonId: bigint; userId: string }): Promise<AttemptSummaryDto[]> {
    const quiz = await this.quizzes.findByLessonId(input.lessonId);
    if (!quiz) {
      throw new QuizNotFoundException({ lessonId: input.lessonId });
    }
    const attempts = await this.attempts.findByUserAndQuiz(input.userId, quiz.id!);
    return attempts.map((a) => toAttemptSummary(a));
  }
}
