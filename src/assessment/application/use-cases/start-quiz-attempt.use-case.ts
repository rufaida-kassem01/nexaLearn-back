import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { QuizAttemptStartedEvent } from '../../domain/events/assessment.events';
import {
  QuizAttemptLimitExceededException,
  QuizNotFoundException,
  QuizNotPublishedException,
} from '../../domain/exceptions/assessment.exceptions';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import type { QuizAttemptRepository } from '../../domain/repositories/quiz-attempt.repository';
import { QUIZ_ATTEMPT_REPOSITORY, QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { LessonCourseResolver } from '../services/lesson-course.resolver';
import { AttemptStartedDto, toAttemptStarted } from '../../presentation/dtos/quiz-response.dtos';

@Injectable()
export class StartQuizAttemptUseCase {
  constructor(
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    @Inject(QUIZ_ATTEMPT_REPOSITORY) private readonly attempts: QuizAttemptRepository,
    @Inject(ENROLLMENT_ACCESS_PORT) private readonly enrollment: EnrollmentAccessPort,
    private readonly lessonCourse: LessonCourseResolver,
    private readonly outbox: OutboxPublisher,
    private readonly prisma: PrismaService,
  ) {}

  async execute(input: { lessonId: bigint; userId: string }): Promise<AttemptStartedDto> {
    const courseId = await this.lessonCourse.resolveCourseId(input.lessonId);
    if (courseId == null) {
      throw new NotFoundException('Lesson not found.');
    }

    const status = await this.enrollment.getEnrollmentStatus(input.userId, courseId);
    if (status !== EnrollmentStatus.ACTIVE) {
      throw new ForbiddenException('An active enrollment is required to take this quiz.');
    }

    const quiz = await this.quizzes.findByLessonId(input.lessonId);
    if (!quiz) {
      throw new QuizNotFoundException({ lessonId: input.lessonId });
    }
    if (!quiz.canBeAttempted()) {
      throw new QuizNotPublishedException(quiz.id ?? BigInt(0));
    }

    // Resume an existing in-progress attempt instead of starting a new one.
    const inProgress = await this.attempts.findInProgressByUser(input.userId, quiz.id!);
    if (inProgress) {
      return toAttemptStarted(inProgress, quiz);
    }

    if (quiz.maxAttempts != null) {
      const used = await this.attempts.countAttemptsByUserAndQuiz(input.userId, quiz.id!);
      if (used >= quiz.maxAttempts) {
        throw new QuizAttemptLimitExceededException(quiz.maxAttempts);
      }
    }

    const attempt = QuizAttemptEntity.start({
      quizId: quiz.id!,
      userId: input.userId,
      timeLimitMins: quiz.timeLimitMins,
    });

    await this.prisma.$transaction(async (tx) => {
      await this.attempts.create(attempt, tx);
      const event = new QuizAttemptStartedEvent({
        attemptId: attempt.id,
        quizId: quiz.id!.toString(),
        lessonId: quiz.lessonId.toString(),
        courseId: courseId.toString(),
        userId: input.userId,
        expiresAt: attempt.expiresAt ? attempt.expiresAt.toISOString() : null,
      });
      await this.outbox.publish(
        tx,
        event as unknown as { id: string; eventName: string; [k: string]: unknown },
      );
    });

    return toAttemptStarted(attempt, quiz);
  }
}
