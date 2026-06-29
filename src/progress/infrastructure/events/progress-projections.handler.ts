import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import {
  InProcessDomainEventDispatcher,
  DomainEvent,
} from '../../../events/in-process-domain-event-dispatcher';
import { PrismaService } from '../../../prisma/prisma.service';
import { CourseCompletedEvent } from '../../domain/events/progress.events';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';

@Injectable()
export class ProgressProjectionsHandler implements OnModuleInit {
  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
    private readonly outboxPublisher: OutboxPublisher,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('progress.lesson.started', (e) =>
      this.onLessonStarted(e),
    );
    this.dispatcher.register('progress.lesson.viewed', (e) => this.onLessonViewed(e));
    this.dispatcher.register('progress.lesson.progress_updated', (e) =>
      this.onLessonProgressUpdated(e),
    );
    this.dispatcher.register('progress.lesson.completed', (e) =>
      this.onLessonCompleted(e),
    );
  }

  private async onLessonStarted(event: DomainEvent): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'ProgressProjectionsHandler.onLessonStarted',
      });
      if (!ok) return;

      const props = (event as any).props as { lessonId: string };
      const { validateEventProps, warnInvalidEvent } = await Promise.resolve(require('../../../common/events/event-contract-validator'));
      const v = validateEventProps(props, { lessonId: 'string' });
      if (!v.valid) {
        warnInvalidEvent(event.eventName, v.reason ?? 'invalid payload');
        return;
      }
      const { lessonId } = props;
      const lid = BigInt(lessonId);
      await tx.lessonAnalytics.upsert({
        where: { lessonId: lid },
        create: {
          lessonId: lid,
          views: 0,
          starts: 1,
          completions: 0,
          avgWatchTime: 0,
          totalWatchTime: 0,
          totalProgressEvents: 0,
        },
        update: { starts: { increment: 1 } },
      });
    });
  }

  private async onLessonViewed(event: DomainEvent): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'ProgressProjectionsHandler.onLessonViewed',
      });
      if (!ok) return;

      const props = (event as any).props as { lessonId: string };
      const { validateEventProps, warnInvalidEvent } = await Promise.resolve(require('../../../common/events/event-contract-validator'));
      const v = validateEventProps(props, { lessonId: 'string' });
      if (!v.valid) {
        warnInvalidEvent(event.eventName, v.reason ?? 'invalid payload');
        return;
      }
      const { lessonId } = props;
      const lid = BigInt(lessonId);
      await tx.lessonAnalytics.upsert({
        where: { lessonId: lid },
        create: {
          lessonId: lid,
          views: 1,
          starts: 0,
          completions: 0,
          avgWatchTime: 0,
          totalWatchTime: 0,
          totalProgressEvents: 0,
        },
        update: { views: { increment: 1 } },
      });
    });
  }

  private async onLessonProgressUpdated(event: DomainEvent): Promise<void> {
    const props = (event as any).props as {
      userId: string;
      courseId: string;
      lessonId: string;
      watchedSeconds: number;
      lastPosition: number;
    };
    const { validateEventProps, warnInvalidEvent } = await Promise.resolve(require('../../../common/events/event-contract-validator'));
    const v = validateEventProps(props, { userId: 'string', courseId: 'string', lessonId: 'string', watchedSeconds: 'number' });
    if (!v.valid) {
      warnInvalidEvent(event.eventName, v.reason ?? 'invalid payload');
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'ProgressProjectionsHandler.onLessonProgressUpdated',
      });
      if (!ok) return;

      const userId = props.userId;
      const courseId = BigInt(props.courseId);
      const lessonId = BigInt(props.lessonId);

      await this.updateResumeView(tx, { userId, courseId });

      // Delta-based analytics aggregation.
      const state = await tx.lessonAnalyticsUserState.upsert({
        where: { userId_lessonId: { userId, lessonId } },
        create: { userId, lessonId, lastWatchedSecondsApplied: 0 },
        update: {},
      });
      const nextWatched = Math.max(0, Math.floor(props.watchedSeconds));
      const prevApplied = state.lastWatchedSecondsApplied;
      const delta = Math.max(0, nextWatched - prevApplied);
      const nextApplied = Math.max(prevApplied, nextWatched);

      await tx.lessonAnalyticsUserState.update({
        where: { userId_lessonId: { userId, lessonId } },
        data: { lastWatchedSecondsApplied: nextApplied },
      });

      const updated = await tx.lessonAnalytics.upsert({
        where: { lessonId },
        create: {
          lessonId,
          views: 0,
          starts: 0,
          completions: 0,
          avgWatchTime: 0,
          totalWatchTime: BigInt(delta),
          totalProgressEvents: 1,
        },
        update: {
          totalWatchTime: { increment: BigInt(delta) },
          totalProgressEvents: { increment: 1 },
        },
      });

      const denom = Math.max(1, updated.totalProgressEvents);
      const avg = Number(updated.totalWatchTime) / denom;
      await tx.lessonAnalytics.update({
        where: { lessonId },
        data: { avgWatchTime: avg },
      });
    });
  }

  private async onLessonCompleted(event: DomainEvent): Promise<void> {
    const props = (event as any).props as {
      userId: string;
      courseId: string;
      lessonId: string;
    };
    const { validateEventProps, warnInvalidEvent } = await Promise.resolve(require('../../../common/events/event-contract-validator'));
    const v = validateEventProps(props, { userId: 'string', courseId: 'string', lessonId: 'string' });
    if (!v.valid) {
      warnInvalidEvent(event.eventName, v.reason ?? 'invalid payload');
      return;
    }
    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'ProgressProjectionsHandler.onLessonCompleted',
      });
      if (!ok) return;

      const userId = props.userId;
      const courseId = BigInt(props.courseId);
      const lessonId = BigInt(props.lessonId);

      await tx.lessonAnalytics.upsert({
        where: { lessonId },
        create: {
          lessonId,
          views: 0,
          starts: 0,
          completions: 1,
          avgWatchTime: 0,
          totalWatchTime: 0,
          totalProgressEvents: 0,
        },
        update: { completions: { increment: 1 } },
      });

      const totalLessons = await tx.lesson.count({
        where: {
          isDeleted: false,
          module: { isDeleted: false, courseId, course: { isDeleted: false } },
        },
      });

      const updated = await tx.courseProgressView.upsert({
        where: { userId_courseId: { userId, courseId } },
        create: {
          userId,
          courseId,
          totalLessons,
          completedLessons: 1,
          progressPercentage: totalLessons > 0 ? Math.floor((1 / totalLessons) * 100) : 0,
          courseCompletedEmitted: false,
        },
        update: {
          totalLessons,
          completedLessons: { increment: 1 },
        },
      });

      const percentage =
        totalLessons > 0
          ? Math.min(100, Math.floor((updated.completedLessons / totalLessons) * 100))
          : 0;
      const finalView = await tx.courseProgressView.update({
        where: { userId_courseId: { userId, courseId } },
        data: { progressPercentage: percentage },
      });

      await this.updateResumeView(tx, { userId, courseId });

      if (finalView.totalLessons > 0 && finalView.completedLessons >= finalView.totalLessons) {
        const gate = await tx.courseProgressView.updateMany({
          where: { userId, courseId, courseCompletedEmitted: false },
          data: { courseCompletedEmitted: true },
        });
        if (gate.count === 1) {
          const courseCompleted = new CourseCompletedEvent({
            userId,
            courseId: courseId.toString(),
            completedAt: new Date().toISOString(),
          });
          await this.outboxPublisher.publishMany([courseCompleted as any], tx);
        }
      }
    });
  }

  private async updateResumeView(
    tx: Prisma.TransactionClient,
    input: { userId: string; courseId: bigint },
  ): Promise<void> {
    const { userId, courseId } = input;
    const lessons = await tx.lesson.findMany({
      where: {
        isDeleted: false,
        module: { isDeleted: false, courseId, course: { isDeleted: false } },
      },
      orderBy: [{ module: { orderIndex: 'asc' } }, { orderIndex: 'asc' }],
      select: { id: true },
    });
    if (lessons.length === 0) return;
    const orderedIds = lessons.map((l) => l.id);

    const progressRows = await tx.lessonProgress.findMany({
      where: { userId, lessonId: { in: orderedIds } },
      select: {
        lessonId: true,
        completed: true,
        watchedSeconds: true,
        lastPosition: true,
        updatedAt: true,
      },
    });
    const byLesson = new Map(progressRows.map((p) => [p.lessonId.toString(), p]));
    const inProgress = progressRows
      .filter((p) => !p.completed && p.watchedSeconds > 0)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];

    let resumeLessonId: bigint;
    let resumePosition = 0;
    if (inProgress) {
      resumeLessonId = inProgress.lessonId;
      resumePosition = inProgress.lastPosition;
    } else {
      const firstNotStarted = orderedIds.find((id) => {
        const p = byLesson.get(id.toString());
        if (!p) return true;
        if (p.completed) return false;
        return p.watchedSeconds <= 0;
      });
      if (firstNotStarted) {
        resumeLessonId = firstNotStarted;
        resumePosition = 0;
      } else {
        resumeLessonId = orderedIds[orderedIds.length - 1];
        resumePosition = byLesson.get(resumeLessonId.toString())?.lastPosition ?? 0;
      }
    }

    await tx.resumeView.upsert({
      where: { userId_courseId: { userId, courseId } },
      create: { userId, courseId, lastLessonId: resumeLessonId, lastPosition: resumePosition },
      update: { lastLessonId: resumeLessonId, lastPosition: resumePosition },
    });
  }
}

