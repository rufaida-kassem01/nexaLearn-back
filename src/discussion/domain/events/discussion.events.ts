import { randomUUID } from 'node:crypto';

abstract class BaseDiscussionEvent {
  id: string;
  occurredAt: Date;
  abstract eventName: string;
  entityId?: string;

  protected constructor(entityId?: string) {
    this.id = randomUUID();
    this.occurredAt = new Date();
    this.entityId = entityId;
  }
}

export class DiscussionThreadCreatedEvent extends BaseDiscussionEvent {
  eventName = 'discussion.thread.created';

  constructor(
    public readonly props: {
      threadId: string;
      lessonId: string;
      courseId: string;
      authorId: string;
      title: string;
    },
  ) {
    super(props.threadId);
  }
}

export class DiscussionPostCreatedEvent extends BaseDiscussionEvent {
  eventName = 'discussion.post.created';

  constructor(
    public readonly props: {
      postId: string;
      threadId: string;
      lessonId: string;
      courseId: string;
      /** The poster (reply author). */
      authorId: string;
      /** The author of the thread being replied to. */
      threadAuthorId: string;
      isInstructorPost: boolean;
    },
  ) {
    super(props.postId);
  }
}

export class DiscussionPostAcceptedEvent extends BaseDiscussionEvent {
  eventName = 'discussion.post.accepted';

  constructor(
    public readonly props: {
      postId: string;
      threadId: string;
      /** Author of the accepted post. */
      authorId: string;
      acceptedByUserId: string;
    },
  ) {
    super(props.postId);
  }
}

export type DiscussionDomainEvent =
  | DiscussionThreadCreatedEvent
  | DiscussionPostCreatedEvent
  | DiscussionPostAcceptedEvent;
