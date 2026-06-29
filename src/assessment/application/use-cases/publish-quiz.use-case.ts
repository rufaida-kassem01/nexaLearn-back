import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { QuizNotFoundException } from '../../domain/exceptions/assessment.exceptions';
import { QuizPublishedEvent } from '../../domain/events/assessment.events';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import { QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { LessonCourseResolver } from '../services/lesson-course.resolver';
import { QuizResponseDto, toQuizResponse } from '../../presentation/dtos/quiz-response.dtos';

export interface PublishQuizInput {
  lessonId: bigint;
  instructorId: string;
  courseId: bigint;
}

@Injectable()
export class PublishQuizUseCase {
  constructor(
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    private readonly lessonCourse: LessonCourseResolver,
    private readonly outbox: OutboxPublisher,
  ) {}

  async execute(input: PublishQuizInput): Promise<QuizResponseDto> {
    const quiz = await this.quizzes.findByLessonId(input.lessonId);
    if (!quiz) {
      throw new QuizNotFoundException({ lessonId: input.lessonId });
    }

    // Enforces the publish gate (≥1 question, valid options per type).
    quiz.publish();
    const saved = await this.quizzes.save(quiz);

    const courseId =
      (await this.lessonCourse.resolveCourseId(input.lessonId)) ?? input.courseId;
    if (courseId == null) {
      throw new NotFoundException('Course not found for lesson.');
    }

    const event = new QuizPublishedEvent({
      quizId: saved.id!.toString(),
      lessonId: saved.lessonId.toString(),
      courseId: courseId.toString(),
    });
    await this.outbox.publishMany([
      event as unknown as { id: string; eventName: string; [k: string]: unknown },
    ]);

    return toQuizResponse(saved);
  }
}
