import {
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { DiscussionThreadNotFoundException } from '../../domain/exceptions/discussion.exceptions';
import {
  DiscussionThreadRepository,
  PostListCursor,
  PostListPage,
} from '../../domain/repositories/discussion-thread.repository';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from '../../domain/repositories/tokens';
import { CourseContextPort } from '../ports/course-context.port';
import { DiscussionThreadDto, toThreadDto } from './discussion-result';

export const DEFAULT_POST_PAGE_SIZE = 20;
export const MAX_POST_PAGE_SIZE = 50;

export interface ThreadWithPosts {
  thread: DiscussionThreadDto;
  posts: PostListPage;
}

@Injectable()
export class ListThreadPostsUseCase {
  constructor(
    @Inject(DISCUSSION_THREAD_REPOSITORY)
    private readonly threads: DiscussionThreadRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
    @Inject(COURSE_CONTEXT_PORT)
    private readonly courseContext: CourseContextPort,
  ) {}

  async execute(input: {
    threadId: string;
    userId: string;
    cursor?: PostListCursor | null;
    limit?: number;
  }): Promise<ThreadWithPosts> {
    const thread = await this.threads.findById(input.threadId);
    if (!thread || thread.isHidden) {
      throw new DiscussionThreadNotFoundException(input.threadId);
    }
    await this.assertCanRead(input.userId, thread.courseId);

    const limit = this.clampLimit(input.limit);
    const posts = await this.threads.findPostsByThread(
      input.threadId,
      input.cursor ?? null,
      limit,
    );
    return { thread: toThreadDto(thread), posts };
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
    if (!limit || limit < 1) return DEFAULT_POST_PAGE_SIZE;
    return Math.min(MAX_POST_PAGE_SIZE, Math.floor(limit));
  }
}
