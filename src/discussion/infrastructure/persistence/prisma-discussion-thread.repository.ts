import { Injectable } from '@nestjs/common';
import { OutboxStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { DiscussionThreadEntity } from '../../domain/entities/discussion-thread.entity';
import { DiscussionPostEntity } from '../../domain/entities/discussion-post.entity';
import { DiscussionDomainEvent } from '../../domain/events/discussion.events';
import { DiscussionThreadConcurrencyException } from '../../domain/exceptions/discussion.exceptions';
import {
  DiscussionThreadRepository,
  PostListCursor,
  PostListItem,
  PostListPage,
  ThreadListCursor,
  ThreadListFilters,
  ThreadListItem,
  ThreadListPage,
} from '../../domain/repositories/discussion-thread.repository';

type ThreadRow = {
  id: string;
  lesson_id: bigint;
  course_id: bigint;
  author_id: string;
  title: string;
  body: string;
  is_resolved: boolean;
  is_pinned: boolean;
  pinned_by_user_id: string | null;
  is_hidden: boolean;
  upvote_count: number;
  post_count: number;
  version: number;
  created_at: Date;
  updated_at: Date;
};

type ThreadListRow = ThreadRow & { author_username: string };

type PostListRow = {
  id: string;
  author_id: string;
  author_username: string;
  body: string;
  is_instructor_post: boolean;
  is_accepted: boolean;
  upvote_count: number;
  created_at: Date;
};

@Injectable()
export class PrismaDiscussionThreadRepository extends DiscussionThreadRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async create(
    thread: DiscussionThreadEntity,
    tx: Prisma.TransactionClient,
  ): Promise<DiscussionThreadEntity> {
    await tx.discussionThread.create({
      data: {
        id: thread.id,
        lessonId: thread.lessonId,
        courseId: thread.courseId,
        authorId: thread.authorId,
        title: thread.title,
        body: thread.body,
        isResolved: thread.isResolved,
        isPinned: thread.isPinned,
        pinnedByUserId: thread.pinnedByUserId,
        isHidden: thread.isHidden,
        upvoteCount: thread.upvoteCount,
        postCount: thread.postCount,
        createdAt: thread.createdAt,
        updatedAt: thread.updatedAt,
      },
    });
    await this.flushEvents(thread.pullDomainEvents(), tx);
    return thread;
  }

  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DiscussionThreadEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.discussionThread.findUnique({
      where: { id },
      include: {
        // Accepted-first then chronological — the aggregate holds the full set.
        posts: { orderBy: [{ isAccepted: 'desc' }, { createdAt: 'asc' }] },
      },
    });
    if (!row) return null;
    return this.toEntity(row, row.posts);
  }

  async findByLesson(
    lessonId: bigint,
    filters: ThreadListFilters,
    cursor: ThreadListCursor | null,
    limit: number,
  ): Promise<ThreadListPage> {
    // Stable keyset pagination spine is (created_at, id). The leading
    // isPinned/upvoteCount keys rank rows within the fetched window; volatile
    // upvote ordering can reshuffle across pages (documented design trade-off).
    const conditions: Prisma.Sql[] = [
      Prisma.sql`t.lesson_id = ${lessonId}`,
      Prisma.sql`t.is_hidden = false`,
    ];
    if (filters.unresolvedOnly) {
      conditions.push(Prisma.sql`t.is_resolved = false`);
    }
    if (cursor) {
      conditions.push(
        Prisma.sql`(t.created_at, t.id) < (${cursor.createdAt}, ${cursor.id})`,
      );
    }
    const where = Prisma.join(conditions, ' AND ');

    const rows = await this.prisma.$queryRaw<ThreadListRow[]>(Prisma.sql`
      SELECT t.id, t.lesson_id, t.course_id, t.author_id, t.title, t.body,
             t.is_resolved, t.is_pinned, t.pinned_by_user_id, t.is_hidden,
             t.upvote_count, t.post_count, t.version, t.created_at, t.updated_at,
             u.username AS author_username
      FROM discussion_threads t
      JOIN users u ON u.id = t.author_id
      WHERE ${where}
      ORDER BY t.is_pinned DESC, t.upvote_count DESC, t.created_at DESC, t.id DESC
      LIMIT ${limit + 1}
    `);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items: ThreadListItem[] = page.map((r) => ({
      id: r.id,
      title: r.title,
      authorId: r.author_id,
      authorUsername: r.author_username,
      isResolved: r.is_resolved,
      isPinned: r.is_pinned,
      upvoteCount: r.upvote_count,
      postCount: r.post_count,
      createdAt: r.created_at,
    }));
    const last = page[page.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? { createdAt: last.created_at, id: last.id } : null,
    };
  }

  async countPinnedByLesson(lessonId: bigint): Promise<number> {
    return this.prisma.discussionThread.count({
      where: { lessonId, isPinned: true, isHidden: false },
    });
  }

  async countOpenByAuthorAndLesson(
    authorId: string,
    lessonId: bigint,
  ): Promise<number> {
    return this.prisma.discussionThread.count({
      where: { authorId, lessonId, isResolved: false, isHidden: false },
    });
  }

  async save(
    thread: DiscussionThreadEntity,
    tx: Prisma.TransactionClient,
  ): Promise<DiscussionThreadEntity> {
    // Optimistic concurrency: only update if the row is still at the loaded
    // version. postCount is intentionally NOT written here (see recordNewPost).
    const result = await tx.discussionThread.updateMany({
      where: { id: thread.id, version: thread.version },
      data: {
        title: thread.title,
        body: thread.body,
        isResolved: thread.isResolved,
        isPinned: thread.isPinned,
        pinnedByUserId: thread.pinnedByUserId,
        isHidden: thread.isHidden,
        version: { increment: 1 },
        updatedAt: thread.updatedAt,
      },
    });
    if (result.count === 0) {
      throw new DiscussionThreadConcurrencyException(thread.id);
    }
    thread.version += 1;
    await this.flushEvents(thread.pullDomainEvents(), tx);
    return thread;
  }

  async recordNewPost(
    thread: DiscussionThreadEntity,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    // Atomic counter bump — no version guard, so concurrent replies cannot lose
    // an increment and never conflict with each other.
    await tx.discussionThread.update({
      where: { id: thread.id },
      data: { postCount: { increment: 1 }, updatedAt: thread.updatedAt },
    });
    await this.flushEvents(thread.pullDomainEvents(), tx);
  }

  async addUpvote(threadId: string, userId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      try {
        await tx.discussionThreadUpvote.create({ data: { threadId, userId } });
      } catch (err) {
        if (this.isUniqueViolation(err)) return false; // already upvoted → no-op
        throw err;
      }
      await tx.discussionThread.update({
        where: { id: threadId },
        data: { upvoteCount: { increment: 1 } },
      });
      return true;
    });
  }

  // ── Post persistence ────────────────────────────────────────────────────────

  async createPost(
    post: DiscussionPostEntity,
    tx: Prisma.TransactionClient,
  ): Promise<DiscussionPostEntity> {
    await tx.discussionPost.create({
      data: {
        id: post.id,
        threadId: post.threadId,
        authorId: post.authorId,
        body: post.body,
        isInstructorPost: post.isInstructorPost,
        isAccepted: post.isAccepted,
        isHidden: post.isHidden,
        upvoteCount: post.upvoteCount,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
      },
    });
    return post;
  }

  async savePost(
    post: DiscussionPostEntity,
    tx: Prisma.TransactionClient,
  ): Promise<DiscussionPostEntity> {
    await tx.discussionPost.update({
      where: { id: post.id },
      data: {
        body: post.body,
        isAccepted: post.isAccepted,
        isHidden: post.isHidden,
        upvoteCount: post.upvoteCount,
        updatedAt: post.updatedAt,
      },
    });
    return post;
  }

  async findPostById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<DiscussionPostEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.discussionPost.findUnique({ where: { id } });
    return row ? this.toPostEntity(row) : null;
  }

  async findPostsByThread(
    threadId: string,
    cursor: PostListCursor | null,
    limit: number,
  ): Promise<PostListPage> {
    // Accepted-first, then chronological. Keyset spine is (created_at, id);
    // the single accepted post is pinned to the top of the first page only.
    const conditions: Prisma.Sql[] = [
      Prisma.sql`p.thread_id = ${threadId}`,
      Prisma.sql`p.is_hidden = false`,
    ];
    if (cursor) {
      conditions.push(
        Prisma.sql`(p.created_at, p.id) > (${cursor.createdAt}, ${cursor.id})`,
      );
    }
    const where = Prisma.join(conditions, ' AND ');

    const rows = await this.prisma.$queryRaw<PostListRow[]>(Prisma.sql`
      SELECT p.id, p.author_id, p.body, p.is_instructor_post, p.is_accepted,
             p.upvote_count, p.created_at, u.username AS author_username
      FROM discussion_posts p
      JOIN users u ON u.id = p.author_id
      WHERE ${where}
      ORDER BY p.is_accepted DESC, p.created_at ASC, p.id ASC
      LIMIT ${limit + 1}
    `);

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const items: PostListItem[] = page.map((r) => ({
      id: r.id,
      authorId: r.author_id,
      authorUsername: r.author_username,
      body: r.body,
      isInstructorPost: r.is_instructor_post,
      isAccepted: r.is_accepted,
      upvoteCount: r.upvote_count,
      createdAt: r.created_at,
    }));
    const last = page[page.length - 1];
    return {
      items,
      nextCursor: hasMore && last ? { createdAt: last.created_at, id: last.id } : null,
    };
  }

  async addPostUpvote(postId: string, userId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      try {
        await tx.discussionPostUpvote.create({ data: { postId, userId } });
      } catch (err) {
        if (this.isUniqueViolation(err)) return false; // already upvoted → no-op
        throw err;
      }
      await tx.discussionPost.update({
        where: { id: postId },
        data: { upvoteCount: { increment: 1 } },
      });
      return true;
    });
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  /** Writes domain events to the outbox in the canonical envelope shape. */
  private async flushEvents(
    events: DiscussionDomainEvent[],
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if (events.length === 0) return;
    await tx.outboxEvent.createMany({
      data: events.map((event) => ({
        id: event.id,
        eventName: event.eventName,
        payload: {
          id: event.id,
          eventName: event.eventName,
          occurredAt: event.occurredAt.toISOString(),
          entityId: event.entityId,
          props: event.props,
        } as unknown as Prisma.InputJsonValue,
        status: OutboxStatus.PENDING,
        retries: 0,
      })),
      skipDuplicates: true,
    });
  }

  private isUniqueViolation(err: unknown): boolean {
    return (
      err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
    );
  }

  private toPostEntity(row: {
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
  }): DiscussionPostEntity {
    return new DiscussionPostEntity({
      id: row.id,
      threadId: row.threadId,
      authorId: row.authorId,
      body: row.body,
      isInstructorPost: row.isInstructorPost,
      isAccepted: row.isAccepted,
      isHidden: row.isHidden,
      upvoteCount: row.upvoteCount,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  /** Maps a camelCase Prisma row (with included posts) to the aggregate. */
  private toEntity(
    row: {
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
      createdAt: Date;
      updatedAt: Date;
    },
    postRows: Array<{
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
    }>,
  ): DiscussionThreadEntity {
    const posts = postRows.map((p) => this.toPostEntity(p));
    return new DiscussionThreadEntity({
      id: row.id,
      lessonId: row.lessonId,
      courseId: row.courseId,
      authorId: row.authorId,
      title: row.title,
      body: row.body,
      isResolved: row.isResolved,
      isPinned: row.isPinned,
      pinnedByUserId: row.pinnedByUserId,
      isHidden: row.isHidden,
      upvoteCount: row.upvoteCount,
      postCount: row.postCount,
      version: row.version,
      posts,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
