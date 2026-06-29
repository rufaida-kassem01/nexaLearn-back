import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import {
  DiscussionThreadRepository,
  ThreadListCursor,
  ThreadListPage,
} from '../../domain/repositories/discussion-thread.repository';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from '../../domain/repositories/tokens';
import { CourseContextPort } from '../ports/course-context.port';

export const DEFAULT_THREAD_PAGE_SIZE = 20;
export const MAX_THREAD_PAGE_SIZE = 50;

@Injectable()
export class ListLessonThreadsUseCase {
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
    userId: string;
    cursor?: ThreadListCursor | null;
    limit?: number;
    unresolvedOnly?: boolean;
  }): Promise<ThreadListPage> {
    const lesson = await this.courseContext.getLessonContext(input.lessonId);
    if (!lesson) {
      throw new NotFoundException('Lesson not found.');
    }
    await this.assertCanRead(input.userId, lesson.courseId);

    const limit = this.clampLimit(input.limit);
    return this.threads.findByLesson(
      input.lessonId,
      { unresolvedOnly: input.unresolvedOnly },
      input.cursor ?? null,
      limit,
    );
  }

  private async assertCanRead(userId: string, courseId: bigint): Promise<void> {
    const isInstructor = await this.courseContext.isCourseInstructor(
      courseId,
      userId,
    );
    if (isInstructor) return;
    const status = await this.enrollmentAccess.getEnrollmentStatus(userId, courseId);
    if (status !== EnrollmentStatus.ACTIVE) {
      throw new ForbiddenException(
        'You must have an active enrollment to view this discussion.',
      );
    }
  }

  private clampLimit(limit?: number): number {
    if (!limit || limit < 1) return DEFAULT_THREAD_PAGE_SIZE;
    return Math.min(MAX_THREAD_PAGE_SIZE, Math.floor(limit));
  }
}
