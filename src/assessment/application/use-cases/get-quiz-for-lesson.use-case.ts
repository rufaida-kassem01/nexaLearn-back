import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import { QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { LessonCourseResolver } from '../services/lesson-course.resolver';
import {
  QuizWithQuestionsDto,
  toQuizForStudent,
  toQuizWithQuestions,
} from '../../presentation/dtos/quiz-response.dtos';

/**
 * Returns the quiz structure for a lesson. Enrolled students get questions
 * WITHOUT the `isCorrect` answer key; the owning instructor gets the full
 * structure WITH it. Viewing questions requires an ACTIVE enrollment.
 */
@Injectable()
export class GetQuizForLessonUseCase {
  constructor(
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    @Inject(ENROLLMENT_ACCESS_PORT) private readonly enrollment: EnrollmentAccessPort,
    private readonly lessonCourse: LessonCourseResolver,
    private readonly prisma: PrismaService,
  ) {}

  async execute(input: {
    lessonId: bigint;
    userId: string | null;
  }): Promise<QuizWithQuestionsDto> {
    const courseId = await this.lessonCourse.resolveCourseId(input.lessonId);
    if (courseId == null) {
      throw new NotFoundException('Lesson not found.');
    }

    const quiz = await this.quizzes.findByLessonId(input.lessonId);
    if (!quiz) {
      throw new NotFoundException('No quiz for this lesson.');
    }

    if (input.userId && (await this.isCourseInstructor(courseId, input.userId))) {
      return toQuizWithQuestions(quiz);
    }

    if (!input.userId) {
      throw new ForbiddenException('Enrollment required to view quiz questions.');
    }
    const status = await this.enrollment.getEnrollmentStatus(input.userId, courseId);
    if (status !== EnrollmentStatus.ACTIVE) {
      throw new ForbiddenException('An active enrollment is required to view this quiz.');
    }

    return toQuizForStudent(quiz);
  }

  private async isCourseInstructor(courseId: bigint, userId: string): Promise<boolean> {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { instructorId: true },
    });
    return course != null && course.instructorId.toString() === userId;
  }
}
