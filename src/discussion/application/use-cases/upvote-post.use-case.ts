import {
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import {
  DiscussionPostNotFoundException,
  DiscussionThreadNotFoundException,
} from '../../domain/exceptions/discussion.exceptions';
import { DiscussionThreadRepository } from '../../domain/repositories/discussion-thread.repository';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from '../../domain/repositories/tokens';
import { CourseContextPort } from '../ports/course-context.port';
import { UpvoteResult } from './upvote-thread.use-case';

@Injectable()
export class UpvotePostUseCase {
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
    postId: string;
    userId: string;
  }): Promise<UpvoteResult> {
    const post = await this.threads.findPostById(input.postId);
    if (!post || post.threadId !== input.threadId) {
      throw new DiscussionPostNotFoundException(input.postId, input.threadId);
    }
    const thread = await this.threads.findById(input.threadId);
    if (!thread) {
      throw new DiscussionThreadNotFoundException(input.threadId);
    }

    const isInstructor = await this.courseContext.isCourseInstructor(
      thread.courseId,
      input.userId,
    );
    if (!isInstructor) {
      const status = await this.enrollmentAccess.getEnrollmentStatus(
        input.userId,
        thread.courseId,
      );
      if (status !== EnrollmentStatus.ACTIVE) {
        throw new ForbiddenException(
          'You must have an active enrollment to upvote.',
        );
      }
    }

    const upvoted = await this.threads.addPostUpvote(input.postId, input.userId);
    return { upvoted };
  }
}
