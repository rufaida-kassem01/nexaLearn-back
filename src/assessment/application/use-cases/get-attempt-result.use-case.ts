import {
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  QuizAttemptNotFoundException,
  QuizNotFoundException,
} from '../../domain/exceptions/assessment.exceptions';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import type { QuizAttemptRepository } from '../../domain/repositories/quiz-attempt.repository';
import { QUIZ_ATTEMPT_REPOSITORY, QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { LessonCourseResolver } from '../services/lesson-course.resolver';
import { AttemptResultDto, toAttemptResult } from '../../presentation/dtos/quiz-response.dtos';

/**
 * Full attempt result. Visible to the attempt owner or the owning course
 * instructor (analytics). Correct answers are only included once GRADED
 * (handled by the response mapper).
 */
@Injectable()
export class GetAttemptResultUseCase {
  constructor(
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    @Inject(QUIZ_ATTEMPT_REPOSITORY) private readonly attempts: QuizAttemptRepository,
    private readonly lessonCourse: LessonCourseResolver,
    private readonly prisma: PrismaService,
  ) {}

  async execute(input: { attemptId: string; userId: string }): Promise<AttemptResultDto> {
    const attempt = await this.attempts.findById(input.attemptId);
    if (!attempt) {
      throw new QuizAttemptNotFoundException(input.attemptId);
    }

    const quiz = await this.quizzes.findById(attempt.quizId);
    if (!quiz) {
      throw new QuizNotFoundException({ quizId: attempt.quizId });
    }

    const isOwner = attempt.userId === input.userId;
    if (!isOwner) {
      const courseId = await this.lessonCourse.resolveCourseId(quiz.lessonId);
      const isInstructor =
        courseId != null && (await this.isCourseInstructor(courseId, input.userId));
      if (!isInstructor) {
        throw new ForbiddenException('You cannot view this attempt.');
      }
    }

    return toAttemptResult(attempt, quiz);
  }

  private async isCourseInstructor(courseId: bigint, userId: string): Promise<boolean> {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { instructorId: true },
    });
    return course != null && course.instructorId.toString() === userId;
  }
}
