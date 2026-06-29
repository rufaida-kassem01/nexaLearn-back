import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import {
  DomainEvent,
  InProcessDomainEventDispatcher,
} from '../../../events/in-process-domain-event-dispatcher';
import { PrismaService } from '../../../prisma/prisma.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import {
  validateEventProps,
  warnInvalidEvent,
} from '../../../common/events/event-contract-validator';

const THREAD_CREATED_HANDLER = 'DiscussionNotificationHandler.onThreadCreated';
const POST_CREATED_HANDLER = 'DiscussionNotificationHandler.onPostCreated';

/**
 * Writes in-app notifications for Discussion Q&A events. Exactly-once delivery
 * is guarded by the ProjectionEventLedger; the ledger claim and the notification
 * insert share one transaction so a crash never leaves a claimed-but-unsent row.
 *
 * Email for new questions is intentionally NOT sent here — it is batched into a
 * daily digest by {@link DailyInstructorQuestionDigestJob}.
 */
@Injectable()
export class DiscussionNotificationHandler implements OnModuleInit {
  private readonly logger = new Logger(DiscussionNotificationHandler.name);

  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('discussion.thread.created', (e) =>
      this.onThreadCreated(e),
    );
    this.dispatcher.register('discussion.post.created', (e) =>
      this.onPostCreated(e),
    );
  }

  private async onThreadCreated(event: DomainEvent): Promise<void> {
    const props = (event as unknown as { props?: Record<string, unknown> }).props;
    const validation = validateEventProps(props, {
      threadId: 'string',
      lessonId: 'string',
      courseId: 'string',
      authorId: 'string',
      title: 'string',
    });
    if (!validation.valid) {
      warnInvalidEvent(event.eventName, validation.reason ?? 'invalid payload');
      return;
    }
    const p = props as {
      threadId: string;
      lessonId: string;
      courseId: string;
      authorId: string;
      title: string;
    };

    const instructorUserId = await this.resolveInstructorUserId(BigInt(p.courseId));
    if (!instructorUserId || instructorUserId === p.authorId) return; // no self-notify

    const lessonTitle = await this.resolveLessonTitle(BigInt(p.lessonId));
    const authorUsername = await this.resolveUsername(p.authorId);

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: THREAD_CREATED_HANDLER,
      });
      if (!claimed) return;
      await tx.notification.create({
        data: {
          userId: instructorUserId,
          type: NotificationType.QUESTION_ASKED,
          title: `New question in ${lessonTitle ?? 'your course'}`,
          body: `${authorUsername ?? 'A student'}: ${p.title}`,
          data: {
            threadId: p.threadId,
            lessonId: p.lessonId,
            courseId: p.courseId,
          },
        },
      });
    });
  }

  private async onPostCreated(event: DomainEvent): Promise<void> {
    const props = (event as unknown as { props?: Record<string, unknown> }).props;
    const validation = validateEventProps(props, {
      postId: 'string',
      threadId: 'string',
      authorId: 'string',
      threadAuthorId: 'string',
    });
    if (!validation.valid) {
      warnInvalidEvent(event.eventName, validation.reason ?? 'invalid payload');
      return;
    }
    const p = props as {
      postId: string;
      threadId: string;
      authorId: string;
      threadAuthorId: string;
    };

    // No self-notification when the thread author replies to their own thread.
    if (p.authorId === p.threadAuthorId) return;

    const threadTitle = await this.resolveThreadTitle(p.threadId);
    const replierUsername = await this.resolveUsername(p.authorId);

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: POST_CREATED_HANDLER,
      });
      if (!claimed) return;
      await tx.notification.create({
        data: {
          userId: p.threadAuthorId,
          type: NotificationType.QUESTION_ANSWERED,
          title: 'New reply on your question',
          body: `${replierUsername ?? 'Someone'} replied to: ${threadTitle ?? 'your question'}`,
          data: { threadId: p.threadId, postId: p.postId },
        },
      });
    });
  }

  private async resolveInstructorUserId(courseId: bigint): Promise<string | null> {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { instructorId: true },
    });
    return course ? course.instructorId.toString() : null;
  }

  private async resolveLessonTitle(lessonId: bigint): Promise<string | null> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { title: true },
    });
    return lesson?.title ?? null;
  }

  private async resolveThreadTitle(threadId: string): Promise<string | null> {
    const thread = await this.prisma.discussionThread.findUnique({
      where: { id: threadId },
      select: { title: true },
    });
    return thread?.title ?? null;
  }

  private async resolveUsername(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { username: true },
    });
    return user?.username ?? null;
  }
}
