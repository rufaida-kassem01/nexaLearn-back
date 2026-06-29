import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { DiscussionThreadEntity } from '../../domain/entities/discussion-thread.entity';
import { DiscussionThreadLimitExceededException } from '../../domain/exceptions/discussion.exceptions';
import { DiscussionThreadRepository } from '../../domain/repositories/discussion-thread.repository';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from '../../domain/repositories/tokens';
import { CourseContextPort } from '../ports/course-context.port';
import { DiscussionThreadDto, toThreadDto } from './discussion-result';

/** Spam guard: a student may keep at most this many open threads per lesson. */
export const MAX_OPEN_THREADS_PER_STUDENT_PER_LESSON = 5;

@Injectable()
export class CreateThreadUseCase {
  constructor(
    @Inject(DISCUSSION_THREAD_REPOSITORY)
    private readonly threads: DiscussionThreadRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
    @Inject(COURSE_CONTEXT_PORT)
    private readonly courseContext: CourseContextPort,
  ) {}

  async execute(input: {
    lessonId: bigint;
    authorId: string;
    title: string;
    body: string;
  }): Promise<DiscussionThreadDto> {
    const lesson = await this.courseContext.getLessonContext(input.lessonId);
    if (!lesson) {
      throw new NotFoundException('Lesson not found.');
    }

    const status = await this.enrollmentAccess.getEnrollmentStatus(
      input.authorId,
      lesson.courseId,
    );
    if (status !== EnrollmentStatus.ACTIVE) {
      throw new ForbiddenException(
        'You must have an active enrollment to start a discussion.',
      );
    }

    const openCount = await this.threads.countOpenByAuthorAndLesson(
      input.authorId,
      input.lessonId,
    );
    if (openCount >= MAX_OPEN_THREADS_PER_STUDENT_PER_LESSON) {
      throw new DiscussionThreadLimitExceededException(
        input.lessonId,
        MAX_OPEN_THREADS_PER_STUDENT_PER_LESSON,
      );
    }

    const thread = DiscussionThreadEntity.create({
      lessonId: input.lessonId,
      courseId: lesson.courseId,
      authorId: input.authorId,
      title: input.title,
      body: input.body,
    });

    const saved = await this.threads.runInTransaction((tx) =>
      this.threads.create(thread, tx),
    );
    return toThreadDto(saved);
  }
}
