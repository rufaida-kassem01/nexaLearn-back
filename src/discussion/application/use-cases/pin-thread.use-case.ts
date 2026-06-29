import { Inject, Injectable } from '@nestjs/common';
import {
  DiscussionAccessDeniedException,
  DiscussionPinLimitExceededException,
  DiscussionThreadNotFoundException,
} from '../../domain/exceptions/discussion.exceptions';
import { DiscussionThreadRepository } from '../../domain/repositories/discussion-thread.repository';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from '../../domain/repositories/tokens';
import { CourseContextPort } from '../ports/course-context.port';
import { DiscussionThreadDto, toThreadDto } from './discussion-result';

/** A lesson may have at most this many pinned threads at once. */
export const MAX_PINNED_THREADS_PER_LESSON = 3;

@Injectable()
export class PinThreadUseCase {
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
        'Only the course instructor can pin a thread.',
      );
    }

    // Cross-aggregate policy: enforced as a guarded use-case check, not an
    // aggregate invariant (the count spans many threads of the lesson).
    if (!thread.isPinned) {
      const pinned = await this.threads.countPinnedByLesson(thread.lessonId);
      if (pinned >= MAX_PINNED_THREADS_PER_LESSON) {
        throw new DiscussionPinLimitExceededException(
          thread.lessonId,
          MAX_PINNED_THREADS_PER_LESSON,
        );
      }
    }

    thread.pin(input.instructorId);
    const saved = await this.threads.runInTransaction((tx) =>
      this.threads.save(thread, tx),
    );
    return toThreadDto(saved);
  }
}
