/**
 * DiscussionPost — a child entity of the DiscussionThread aggregate. It has no
 * identity or lifecycle outside its thread; mutations are mediated by the root
 * (see {@link DiscussionThreadEntity}). The in-memory `upvotedBy` set models the
 * domain rule "one upvote per user"; durable idempotency is enforced by the
 * discussion_post_upvotes composite primary key at the persistence layer.
 */
export interface DiscussionPostProps {
  id: string;
  threadId: string;
  authorId: string;
  body: string;
  isInstructorPost: boolean;
  isAccepted: boolean;
  isHidden: boolean;
  upvoteCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export class DiscussionPostEntity {
  readonly id: string;
  readonly threadId: string;
  readonly authorId: string;
  body: string;
  readonly isInstructorPost: boolean;
  isAccepted: boolean;
  isHidden: boolean;
  upvoteCount: number;
  readonly createdAt: Date;
  updatedAt: Date;
  private readonly upvotedBy = new Set<string>();

  constructor(props: DiscussionPostProps) {
    this.id = props.id;
    this.threadId = props.threadId;
    this.authorId = props.authorId;
    this.body = props.body;
    this.isInstructorPost = props.isInstructorPost;
    this.isAccepted = props.isAccepted;
    this.isHidden = props.isHidden;
    this.upvoteCount = props.upvoteCount;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  /** Idempotent in-memory upvote; persistence enforces the durable guarantee. */
  upvote(userId: string): void {
    if (this.upvotedBy.has(userId)) return;
    this.upvotedBy.add(userId);
    this.upvoteCount += 1;
    this.updatedAt = new Date();
  }

  /** Moderation soft-delete (hide). Idempotent. */
  softDelete(): void {
    if (this.isHidden) return;
    this.isHidden = true;
    this.updatedAt = new Date();
  }
}
