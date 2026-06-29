export class DiscussionThreadNotFoundException extends Error {
  constructor(threadId: string) {
    super(`Discussion thread ${threadId} was not found.`);
    this.name = 'DiscussionThreadNotFoundException';
  }
}

export class DiscussionPostNotFoundException extends Error {
  constructor(postId: string, threadId?: string) {
    super(
      threadId
        ? `Discussion post ${postId} was not found in thread ${threadId}.`
        : `Discussion post ${postId} was not found.`,
    );
    this.name = 'DiscussionPostNotFoundException';
  }
}

export class DiscussionPostAlreadyAcceptedException extends Error {
  constructor(postId: string) {
    super(`Discussion post ${postId} is already accepted.`);
    this.name = 'DiscussionPostAlreadyAcceptedException';
  }
}

export class DiscussionThreadHiddenException extends Error {
  constructor(threadId: string) {
    super(`Discussion thread ${threadId} is hidden and cannot accept new posts.`);
    this.name = 'DiscussionThreadHiddenException';
  }
}

export class DiscussionPinLimitExceededException extends Error {
  constructor(lessonId: bigint, limit: number) {
    super(
      `Lesson ${lessonId.toString()} already has the maximum of ${limit} pinned threads.`,
    );
    this.name = 'DiscussionPinLimitExceededException';
  }
}

export class DiscussionThreadLimitExceededException extends Error {
  constructor(lessonId: bigint, limit: number) {
    super(
      `You have reached the maximum of ${limit} open threads for lesson ${lessonId.toString()}.`,
    );
    this.name = 'DiscussionThreadLimitExceededException';
  }
}

export class DiscussionThreadConcurrencyException extends Error {
  constructor(threadId: string) {
    super(
      `Discussion thread ${threadId} was modified concurrently; please retry.`,
    );
    this.name = 'DiscussionThreadConcurrencyException';
  }
}

export class DiscussionAccessDeniedException extends Error {
  constructor(reason = 'You are not allowed to perform this action.') {
    super(reason);
    this.name = 'DiscussionAccessDeniedException';
  }
}
