import { Inject, Injectable } from '@nestjs/common';
import { QuizNotFoundException } from '../../domain/exceptions/assessment.exceptions';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import { QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import {
  QuizWithQuestionsDto,
  toQuizWithQuestions,
} from '../../presentation/dtos/quiz-response.dtos';

@Injectable()
export class RemoveQuestionUseCase {
  constructor(@Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository) {}

  async execute(input: {
    lessonId: bigint;
    instructorId: string;
    questionId: bigint;
  }): Promise<QuizWithQuestionsDto> {
    const quiz = await this.quizzes.findByLessonId(input.lessonId);
    if (!quiz) {
      throw new QuizNotFoundException({ lessonId: input.lessonId });
    }
    // Throws QuizAlreadyPublishedException if not a draft.
    quiz.removeQuestion(input.questionId);
    const saved = await this.quizzes.save(quiz);
    return toQuizWithQuestions(saved);
  }
}
