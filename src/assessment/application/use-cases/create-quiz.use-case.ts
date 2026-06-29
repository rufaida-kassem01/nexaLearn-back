import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QuizEntity } from '../../domain/entities/quiz.entity';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import { QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { LessonCourseResolver } from '../services/lesson-course.resolver';
import { QuizResponseDto, toQuizResponse } from '../../presentation/dtos/quiz-response.dtos';

export interface CreateQuizInput {
  instructorId: string;
  courseId: bigint;
  lessonId: bigint;
  title: string;
  description?: string | null;
  passingScore?: number;
  timeLimitMins?: number | null;
  maxAttempts?: number | null;
}

@Injectable()
export class CreateQuizUseCase {
  constructor(
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    private readonly lessonCourse: LessonCourseResolver,
  ) {}

  async execute(input: CreateQuizInput): Promise<QuizResponseDto> {
    if (!(await this.lessonCourse.lessonBelongsToCourse(input.lessonId, input.courseId))) {
      throw new NotFoundException('Lesson not found in this course.');
    }

    const existing = await this.quizzes.findByLessonId(input.lessonId);
    if (existing) {
      throw new ConflictException('A quiz already exists for this lesson.');
    }

    const quiz = QuizEntity.create({
      lessonId: input.lessonId,
      title: input.title,
      description: input.description ?? null,
      passingScore: input.passingScore,
      timeLimitMins: input.timeLimitMins ?? null,
      maxAttempts: input.maxAttempts ?? null,
    });

    const saved = await this.quizzes.create(quiz);
    return toQuizResponse(saved);
  }
}
