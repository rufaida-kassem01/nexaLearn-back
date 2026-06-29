import { Prisma } from '@prisma/client';
import { DiscussionThreadEntity } from '../entities/discussion-thread.entity';
import { DiscussionPostEntity } from '../entities/discussion-post.entity';

/** Filters for the lesson thread listing. */
export interface ThreadListFilters {
  unresolvedOnly?: boolean;
}

/** Opaque cursor for stable keyset pagination (createdAt + id tiebreak). */
export interface ThreadListCursor {
  createdAt: Date;
  id: string;
}

/** A read-model row for the lesson listing — denormalized, not a full aggregate. */
export interface ThreadListItem {
  id: string;
  title: string;
  authorId: string;
  authorUsername: string;
  isResolved: boolean;
  isPinned: boolean;
  upvoteCount: number;
  postCount: number;
  createdAt: Date;
}

export interface ThreadListPage {
  items: ThreadListItem[];
  nextCursor: ThreadListCursor | null;
}

export interface PostListCursor {
  createdAt: Date;
  id: string;
}

/** A read-model row for the thread post listing (denormalized author username). */
export interface PostListItem {
  id: string;
  authorId: string;
  authorUsername: string;
  body: string;
  isInstructorPost: boolean;
  isAccepted: boolean;
  upvoteCount: number;
  createdAt: Date;
}

export interface PostListPage {
  items: PostListItem[];
  nextCursor: PostListCursor | null;
}

/**
 * The single repository for the DiscussionThread aggregate. Posts are child
 * entities and have NO repository of their own — every post read/write goes
 * through the aggregate's repository here.
 */
export abstract class DiscussionThreadRepository {
  abstract runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;

  /** Insert a new thread and flush its domain events to the outbox. */
  abstract create(
    thread: DiscussionThreadEntity,
    tx: Prisma.TransactionClient,
  ): Promise<DiscussionThreadEntity>;

  /** Load a thread aggregate with its posts hydrated (ordered for accept/display). */
  abstract findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DiscussionThreadEntity | null>;

  /**
   * Read-model listing for a lesson, sorted: isPinned DESC, upvoteCount DESC,
   * createdAt DESC. Joins users for the author username. Hidden threads excluded.
   */
  abstract findByLesson(
    lessonId: bigint,
    filters: ThreadListFilters,
    cursor: ThreadListCursor | null,
    limit: number,
  ): Promise<ThreadListPage>;

  /** Pinned-thread count for the per-lesson pin limit guard. */
  abstract countPinnedByLesson(lessonId: bigint): Promise<number>;

  /** Open (non-resolved, non-hidden) thread count for the per-student spam guard. */
  abstract countOpenByAuthorAndLesson(
    authorId: string,
    lessonId: bigint,
  ): Promise<number>;

  /**
   * Persist scalar state mutations (resolved/pinned/hidden/title/body) under
   * optimistic concurrency control. Throws DiscussionThreadConcurrencyException
   * if the thread changed since it was loaded. Does NOT write postCount — that
   * counter is maintained only via the atomic {@link recordNewPost}.
   */
  abstract save(
    thread: DiscussionThreadEntity,
    tx: Prisma.TransactionClient,
  ): Promise<DiscussionThreadEntity>;

  /**
   * Atomically increment postCount (no read-modify-write, no version bump, so
   * concurrent replies never lose an increment) and flush the thread's pending
   * domain events. Called when a new post has just been inserted.
   */
  abstract recordNewPost(
    thread: DiscussionThreadEntity,
    tx: Prisma.TransactionClient,
  ): Promise<void>;

  /**
   * Atomically record a thread upvote and increment the denormalized counter.
   * Returns false when the user had already upvoted (no counter change).
   */
  abstract addUpvote(threadId: string, userId: string): Promise<boolean>;

  // ── Post persistence (child entities of the aggregate) ──────────────────────

  /** Insert a new post row. */
  abstract createPost(
    post: DiscussionPostEntity,
    tx: Prisma.TransactionClient,
  ): Promise<DiscussionPostEntity>;

  /** Persist scalar mutations (isAccepted/isHidden/upvoteCount) for one post. */
  abstract savePost(
    post: DiscussionPostEntity,
    tx: Prisma.TransactionClient,
  ): Promise<DiscussionPostEntity>;

  abstract findPostById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DiscussionPostEntity | null>;

  /**
   * Read-model listing for a thread, sorted accepted-first then createdAt ASC.
   * Hidden posts excluded. Joins users for author username.
   */
  abstract findPostsByThread(
    threadId: string,
    cursor: PostListCursor | null,
    limit: number,
  ): Promise<PostListPage>;

  /**
   * Atomically record a post upvote and increment the denormalized counter.
   * Returns false when the user had already upvoted (no counter change).
   */
  abstract addPostUpvote(postId: string, userId: string): Promise<boolean>;
}
