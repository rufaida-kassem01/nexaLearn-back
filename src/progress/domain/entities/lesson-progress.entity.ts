import type { LessonCompletedEvent, LessonProgressUpdatedEvent, LessonStartedEvent } from '../events/progress.events';
import {
  LessonCompletedEvent as LessonCompletedEventImpl,
  LessonProgressUpdatedEvent as LessonProgressUpdatedEventImpl,
  LessonStartedEvent as LessonStartedEventImpl,
} from '../events/progress.events';

export type LessonProgressProps = {
  id: string | null;
  userId: string;
  lessonId: bigint;
  watchedSeconds: number;
  completed: boolean;
  lastPosition: number;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const COMPLETION_THRESHOLD = 0.8;

export class LessonProgressEntity {
  id: string | null;
  readonly userId: string;
  readonly lessonId: bigint;
  watchedSeconds: number;
  completed: boolean;
  lastPosition: number;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  private readonly domainEvents: Array<
    LessonStartedEvent | LessonProgressUpdatedEvent | LessonCompletedEvent
  > = [];

  constructor(props: LessonProgressProps) {
    this.id = props.id;
    this.userId = props.userId;
    this.lessonId = props.lessonId;
    this.watchedSeconds = props.watchedSeconds;
    this.completed = props.completed;
    this.lastPosition = props.lastPosition;
    this.completedAt = props.completedAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  static start(input: { userId: string; lessonId: bigint; now?: Date }): LessonProgressEntity {
    const now = input.now ?? new Date();
    return new LessonProgressEntity({
      id: null,
      userId: input.userId,
      lessonId: input.lessonId,
      watchedSeconds: 0,
      completed: false,
      lastPosition: 0,
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  emitStartedEvent(input: { courseId: bigint }): void {
    this.addDomainEvent(
      new LessonStartedEventImpl({
        userId: this.userId,
        courseId: input.courseId.toString(),
        lessonId: this.lessonId.toString(),
      }),
    );
  }

  updateProgress(input: {
    seconds: number;
    lastPosition?: number;
    courseId: bigint;
    lessonDurationSecs: number | null;
    now?: Date;
  }): void {
    const now = input.now ?? new Date();
    const nextSeconds = Math.max(0, Math.floor(input.seconds));
    const nextWatched = Math.max(this.watchedSeconds, nextSeconds);

    const lastPosition =
      input.lastPosition == null ? this.lastPosition : Math.max(0, Math.floor(input.lastPosition));

    const changed = nextWatched !== this.watchedSeconds || lastPosition !== this.lastPosition;
    this.watchedSeconds = nextWatched;
    this.lastPosition = lastPosition;
    if (changed) {
      this.updatedAt = now;
      this.addDomainEvent(
        new LessonProgressUpdatedEventImpl({
          userId: this.userId,
          courseId: input.courseId.toString(),
          lessonId: this.lessonId.toString(),
          watchedSeconds: this.watchedSeconds,
          lastPosition: this.lastPosition,
          completed: this.completed,
        }),
      );
    }

    if (!this.completed && this.shouldAutoComplete(input.lessonDurationSecs)) {
      this.markCompleted({ courseId: input.courseId, now });
    }
  }

  markCompleted(input: { courseId: bigint; now?: Date }): void {
    if (this.completed) {
      throw new Error('Lesson progress cannot be completed twice.');
    }
    const now = input.now ?? new Date();
    this.completed = true;
    this.completedAt = now;
    this.updatedAt = now;
    this.addDomainEvent(
      new LessonCompletedEventImpl({
        userId: this.userId,
        courseId: input.courseId.toString(),
        lessonId: this.lessonId.toString(),
        watchedSeconds: this.watchedSeconds,
        completedAt: now.toISOString(),
      }),
    );
  }

  updateLastPosition(input: { position: number; courseId: bigint; now?: Date }): void {
    const now = input.now ?? new Date();
    const next = Math.max(0, Math.floor(input.position));
    if (next === this.lastPosition) return;
    this.lastPosition = next;
    this.updatedAt = now;
    this.addDomainEvent(
      new LessonProgressUpdatedEventImpl({
        userId: this.userId,
        courseId: input.courseId.toString(),
        lessonId: this.lessonId.toString(),
        watchedSeconds: this.watchedSeconds,
        lastPosition: this.lastPosition,
        completed: this.completed,
      }),
    );
  }

  pullDomainEvents(): Array<
    LessonStartedEvent | LessonProgressUpdatedEvent | LessonCompletedEvent
  > {
    const events = [...this.domainEvents];
    this.domainEvents.length = 0;
    return events;
  }

  private shouldAutoComplete(durationSecs: number | null): boolean {
    if (!durationSecs || durationSecs <= 0) return false;
    return this.watchedSeconds >= Math.ceil(durationSecs * COMPLETION_THRESHOLD);
  }

  private addDomainEvent(event: any): void {
    this.domainEvents.push(event);
  }
}

