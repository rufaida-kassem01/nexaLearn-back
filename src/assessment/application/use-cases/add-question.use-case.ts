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

export interface AddQuestionInput {
  lessonId: bigint;
  instructorId: string;
  questionText: string;
  type: QuestionType;
  points?: number;
  orderIndex?: number;
  options: Array<{ optionText: string; isCorrect: boolean; orderIndex?: number }>;
}

@Injectable()
export class AddQuestionUseCase {
  constructor(@Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository) {}

  async execute(input: AddQuestionInput): Promise<QuizWithQuestionsDto> {
    if (!QuizEntity.isSupportedType(input.type)) {
      throw new BadRequestException(`Unsupported question type: ${input.type}.`);
    }

    const quiz = await this.quizzes.findByLessonId(input.lessonId);
    if (!quiz) {
      throw new QuizNotFoundException({ lessonId: input.lessonId });
    }

    // Throws QuizAlreadyPublishedException if the quiz is not a draft.
    quiz.addQuestion({
      questionText: input.questionText,
      type: input.type,
      points: input.points,
      orderIndex: input.orderIndex,
      options: input.options,
    });

    const saved = await this.quizzes.save(quiz);
    return toQuizWithQuestions(saved);
  }
}
