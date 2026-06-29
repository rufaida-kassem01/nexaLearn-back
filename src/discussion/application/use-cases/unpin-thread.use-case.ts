import { Inject, Injectable } from '@nestjs/common';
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
import { DiscussionThreadDto, toThreadDto } from './discussion-result';

@Injectable()
export class UnpinThreadUseCase {
  constructor(
    @Inject(DISCUSSION_THREAD_REPOSITORY)
    private readonly threads: DiscussionThreadRepository,
    @Inject(COURSE_CONTEXT_PORT)
    private readonly courseContext: CourseContextPort,
  ) {}

  async execute(input: {
    threadId: string;
    instructorId: string;
  }): Promise<DiscussionThreadDto> {
    const thread = await this.threads.findById(input.threadId);
    if (!thread) {
      throw new DiscussionThreadNotFoundException(input.threadId);
    }

    const isInstructor = await this.courseContext.isCourseInstructor(
      thread.courseId,
      input.instructorId,
    );
    if (!isInstructor) {
      throw new DiscussionAccessDeniedException(
        'Only the course instructor can unpin a thread.',
      );
    }

    thread.unpin();
    const saved = await this.threads.runInTransaction((tx) =>
      this.threads.save(thread, tx),
    );
    return toThreadDto(saved);
  }
}
