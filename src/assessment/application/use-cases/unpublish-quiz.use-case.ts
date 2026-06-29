import { Inject, Injectable } from '@nestjs/common';
import { QuizNotFoundException } from '../../domain/exceptions/assessment.exceptions';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import { QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { QuizResponseDto, toQuizResponse } from '../../presentation/dtos/quiz-response.dtos';

@Injectable()
export class UnpublishQuizUseCase {
  constructor(@Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository) {}

  async execute(input: { lessonId: bigint; instructorId: string }): Promise<QuizResponseDto> {
    const quiz = await this.quizzes.findByLessonId(input.lessonId);
    if (!quiz) {
      throw new QuizNotFoundException({ lessonId: input.lessonId });
    }
    quiz.unpublish();
    const saved = await this.quizzes.save(quiz);
    return toQuizResponse(saved);
  }
}
