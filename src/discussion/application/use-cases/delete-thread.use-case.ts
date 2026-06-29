import { Inject, Injectable } from '@nestjs/common';
import { RoleReader } from '../../../instructor/application/ports/role-reader';
import {
  DiscussionAccessDeniedException,
  DiscussionThreadNotFoundException,
} from '../../domain/exceptions/discussion.exceptions';
import { DiscussionThreadRepository } from '../../domain/repositories/discussion-thread.repository';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from '../../domain/repositories/tokens';
import { CourseContextPort } from '../ports/course-context.port';

/**
 * Soft-deletes (hides) a thread for moderation. Allowed for the course
 * instructor (own course) or any admin (global).
 */
@Injectable()
export class DeleteThreadUseCase {
  constructor(
    @Inject(DISCUSSION_THREAD_REPOSITORY)
    private readonly threads: DiscussionThreadRepository,
    @Inject(COURSE_CONTEXT_PORT)
    private readonly courseContext: CourseContextPort,
    private readonly roleReader: RoleReader,
  ) {}

  async execute(input: { threadId: string; userId: string }): Promise<void> {
    const thread = await this.threads.findById(input.threadId);
    if (!thread) {
      throw new DiscussionThreadNotFoundException(input.threadId);
    }

    const isInstructor = await this.courseContext.isCourseInstructor(
      thread.courseId,
      input.userId,
    );
    const isAdmin = isInstructor ? false : await this.roleReader.isAdmin(input.userId);
    if (!isInstructor && !isAdmin) {
      throw new DiscussionAccessDeniedException(
        'Only the course instructor or an admin can delete this thread.',
      );
    }

    thread.softDelete();
    await this.threads.runInTransaction((tx) => this.threads.save(thread, tx));
  }
}
