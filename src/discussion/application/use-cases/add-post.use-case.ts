import {
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { DiscussionThreadNotFoundException } from '../../domain/exceptions/discussion.exceptions';
import { DiscussionThreadRepository } from '../../domain/repositories/discussion-thread.repository';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from '../../domain/repositories/tokens';
import { CourseContextPort } from '../ports/course-context.port';
import { DiscussionPostDto, toPostDto } from './discussion-result';

@Injectable()
export class AddPostUseCase {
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
    authorId: string;
    body: string;
  }): Promise<DiscussionPostDto> {
    const thread = await this.threads.findById(input.threadId);
    if (!thread) {
      throw new DiscussionThreadNotFoundException(input.threadId);
    }

    // The course instructor may reply without an enrollment; the flag is
    // derived from identity, never trusted from the client.
    const isInstructorPost = await this.courseContext.isCourseInstructor(
      thread.courseId,
      input.authorId,
    );

    if (!isInstructorPost) {
      const status = await this.enrollmentAccess.getEnrollmentStatus(
        input.authorId,
        thread.courseId,
      );
      if (status !== EnrollmentStatus.ACTIVE) {
        throw new ForbiddenException(
          'You must have an active enrollment to reply in this discussion.',
        );
      }
    }

    const post = thread.addPost({
      authorId: input.authorId,
      body: input.body,
      isInstructorPost,
    });

    await this.threads.runInTransaction(async (tx) => {
      await this.threads.createPost(post, tx);
      // Atomic postCount increment + flushes the DiscussionPostCreated event.
      await this.threads.recordNewPost(thread, tx);
    });

    return toPostDto(post);
  }
}
