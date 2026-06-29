import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuestionType } from '../../domain/question-type';
import { QuizNotFoundException } from '../../domain/exceptions/assessment.exceptions';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import { QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import {
  QuizWithQuestionsDto,
  toQuizWithQuestions,
} from '../../presentation/dtos/quiz-response.dtos';

export interface UpdateQuestionInput {
  lessonId: bigint;
  instructorId: string;
  questionId: bigint;
  questionText: string;
  type: QuestionType;
  points?: number;
  options: Array<{ optionText: string; isCorrect: boolean; orderIndex?: number }>;
}

/**
 * Edits a question by replacing it in place (remove + add at the same position).
 * Only valid on a DRAFT quiz; the aggregate's assertions enforce that.
 */
@Injectable()
export class UpdateQuestionUseCase {
  constructor(@Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository) {}

  async execute(input: UpdateQuestionInput): Promise<QuizWithQuestionsDto> {
    if (!QuizEntity.isSupportedType(input.type)) {
      throw new BadRequestException(`Unsupported question type: ${input.type}.`);
    }

    const quiz = await this.quizzes.findByLessonId(input.lessonId);
    if (!quiz) {
      throw new QuizNotFoundException({ lessonId: input.lessonId });
    }

    const existing = quiz.getQuestions().find((q) => q.id === input.questionId);
    if (!existing) {
      throw new QuizNotFoundException({ quizId: quiz.id ?? undefined });
    }
    const orderIndex = existing.orderIndex;

    quiz.removeQuestion(input.questionId);
    quiz.addQuestion({
      questionText: input.questionText,
      type: input.type,
      points: input.points,
      orderIndex,
      options: input.options,
    });

    const saved = await this.quizzes.save(quiz);
    return toQuizWithQuestions(saved);
  }
}
