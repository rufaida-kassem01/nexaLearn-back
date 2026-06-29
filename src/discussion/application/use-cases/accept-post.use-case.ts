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

@Injectable()
export class AcceptPostUseCase {
  constructor(
    @Inject(DISCUSSION_THREAD_REPOSITORY)
    private readonly threads: DiscussionThreadRepository,
    @Inject(COURSE_CONTEXT_PORT)
    private readonly courseContext: CourseContextPort,
  ) {}

  async execute(input: {
    threadId: string;
    postId: string;
    userId: string;
  }): Promise<void> {
    const thread = await this.threads.findById(input.threadId);
    if (!thread) {
      throw new DiscussionThreadNotFoundException(input.threadId);
    }

    const isInstructor = await this.courseContext.isCourseInstructor(
      thread.courseId,
      input.userId,
    );
    if (input.userId !== thread.authorId && !isInstructor) {
      throw new DiscussionAccessDeniedException(
        'Only the thread author or the course instructor can accept an answer.',
      );
    }

    // Capture the previously accepted post (if any) before the aggregate clears
    // it, so we can persist the clear before setting the new accepted post —
    // required to satisfy the one-accepted-per-thread partial unique index.
    const priorAccepted = thread.posts.find((p) => p.isAccepted) ?? null;

    // Throws DiscussionPostNotFound / AlreadyAccepted.
    thread.acceptPost(input.postId, input.userId);
    const accepted = thread.posts.find((p) => p.id === input.postId)!;

    await this.threads.runInTransaction(async (tx) => {
      if (priorAccepted && priorAccepted.id !== accepted.id) {
        await this.threads.savePost(priorAccepted, tx); // clears is_accepted first
      }
      await this.threads.savePost(accepted, tx);
      // Persists isResolved (under OCC) and flushes the PostAccepted event.
      await this.threads.save(thread, tx);
    });
  }
}
