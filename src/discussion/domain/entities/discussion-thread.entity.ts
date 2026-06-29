import { randomUUID } from 'node:crypto';
import { DiscussionPostEntity } from './discussion-post.entity';
import {
  DiscussionDomainEvent,
  DiscussionPostAcceptedEvent,
  DiscussionPostCreatedEvent,
  DiscussionThreadCreatedEvent,
} from '../events/discussion.events';
import {
  DiscussionPostAlreadyAcceptedException,
  DiscussionPostNotFoundException,
  DiscussionThreadHiddenException,
} from '../exceptions/discussion.exceptions';

export interface DiscussionThreadProps {
  id: string;
  lessonId: bigint;
  courseId: bigint;
  authorId: string;
  title: string;
  body: string;
  isResolved: boolean;
  isPinned: boolean;
  pinnedByUserId: string | null;
  isHidden: boolean;
  upvoteCount: number;
  postCount: number;
  version: number;
  posts: DiscussionPostEntity[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AddPostInput {
  authorId: string;
  body: string;
  isInstructorPost: boolean;
  now?: Date;
}

export interface CreateThreadInput {
  lessonId: bigint;
  courseId: bigint;
  authorId: string;
  title: string;
  body: string;
  now?: Date;
}

/**
 * DiscussionThread — aggregate root. Owns its posts (child entities), its
 * resolved/pinned/hidden state, and the invariants over them: at most one
 * accepted post, and resolution implied by an accepted answer. Cross-aggregate
 * policies (per-lesson pin/spam limits) live in the use-case layer, not here.
 */
export class DiscussionThreadEntity {
  readonly id: string;
  readonly lessonId: bigint;
  readonly courseId: bigint;
  readonly authorId: string;
  title: string;
  body: string;
  isResolved: boolean;
  isPinned: boolean;
  pinnedByUserId: string | null;
  isHidden: boolean;
  upvoteCount: number;
  postCount: number;
  version: number;
  readonly posts: DiscussionPostEntity[];
  readonly createdAt: Date;
  updatedAt: Date;
  private readonly upvotedBy = new Set<string>();
  private readonly domainEvents: DiscussionDomainEvent[] = [];

  constructor(props: DiscussionThreadProps) {
    this.id = props.id;
    this.lessonId = props.lessonId;
    this.courseId = props.courseId;
    this.authorId = props.authorId;
    this.title = props.title;
    this.body = props.body;
    this.isResolved = props.isResolved;
    this.isPinned = props.isPinned;
    this.pinnedByUserId = props.pinnedByUserId;
    this.isHidden = props.isHidden;
    this.upvoteCount = props.upvoteCount;
    this.postCount = props.postCount;
    this.version = props.version;
    this.posts = props.posts;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  static create(input: CreateThreadInput): DiscussionThreadEntity {
    const now = input.now ?? new Date();
    const thread = new DiscussionThreadEntity({
      id: randomUUID(),
      lessonId: input.lessonId,
      courseId: input.courseId,
      authorId: input.authorId,
      title: input.title,
      body: input.body,
      isResolved: false,
      isPinned: false,
      pinnedByUserId: null,
      isHidden: false,
      upvoteCount: 0,
      postCount: 0,
      version: 0,
      posts: [],
      createdAt: now,
      updatedAt: now,
    });
    thread.addEvent(
      new DiscussionThreadCreatedEvent({
        threadId: thread.id,
        lessonId: thread.lessonId.toString(),
        courseId: thread.courseId.toString(),
        authorId: thread.authorId,
        title: thread.title,
      }),
    );
    return thread;
  }

  /** Append a reply. Hidden threads are closed to new posts. */
  addPost(input: AddPostInput): DiscussionPostEntity {
    if (this.isHidden) {
      throw new DiscussionThreadHiddenException(this.id);
    }
    const now = input.now ?? new Date();
    const post = new DiscussionPostEntity({
      id: randomUUID(),
      threadId: this.id,
      authorId: input.authorId,
      body: input.body,
      isInstructorPost: input.isInstructorPost,
      isAccepted: false,
      isHidden: false,
      upvoteCount: 0,
      createdAt: now,
      updatedAt: now,
    });
    this.posts.push(post);
    this.postCount += 1;
    this.updatedAt = now;
    this.addEvent(
      new DiscussionPostCreatedEvent({
        postId: post.id,
        threadId: this.id,
        lessonId: this.lessonId.toString(),
        courseId: this.courseId.toString(),
        authorId: post.authorId,
        threadAuthorId: this.authorId,
        isInstructorPost: post.isInstructorPost,
      }),
    );
    return post;
  }

  /**
   * Mark a post as the accepted answer and resolve the thread. Enforces the
   * single-accepted-answer invariant (also backstopped by a partial unique
   * index in the database).
   */
  acceptPost(postId: string, acceptedBy: string): void {
    const post = this.posts.find((p) => p.id === postId);
    if (!post) {
      throw new DiscussionPostNotFoundException(postId, this.id);
    }
    if (post.isAccepted) {
      throw new DiscussionPostAlreadyAcceptedException(postId);
    }
    // Clear any previously accepted answer to keep the invariant.
    for (const p of this.posts) {
      if (p.isAccepted) {
        p.isAccepted = false;
        p.updatedAt = new Date();
      }
    }
    post.isAccepted = true;
    post.updatedAt = new Date();
    this.isResolved = true;
    this.updatedAt = new Date();
    this.addEvent(
      new DiscussionPostAcceptedEvent({
        postId: post.id,
        threadId: this.id,
        authorId: post.authorId,
        acceptedByUserId: acceptedBy,
      }),
    );
  }

  /** Idempotent in-memory upvote; persistence enforces the durable guarantee. */
  upvote(userId: string): void {
    if (this.upvotedBy.has(userId)) return;
    this.upvotedBy.add(userId);
    this.upvoteCount += 1;
    this.updatedAt = new Date();
  }

  pin(pinnedBy: string): void {
    this.isPinned = true;
    this.pinnedByUserId = pinnedBy;
    this.updatedAt = new Date();
  }

  unpin(): void {
    this.isPinned = false;
    this.pinnedByUserId = null;
    this.updatedAt = new Date();
  }

  /** Moderation soft-delete (hide). Idempotent. */
  softDelete(): void {
    if (this.isHidden) return;
    this.isHidden = true;
    this.updatedAt = new Date();
  }

  private addEvent(event: DiscussionDomainEvent): void {
    this.domainEvents.push(event);
  }

  pullDomainEvents(): DiscussionDomainEvent[] {
    const events = [...this.domainEvents];
    this.domainEvents.length = 0;
    return events;
  }
}
