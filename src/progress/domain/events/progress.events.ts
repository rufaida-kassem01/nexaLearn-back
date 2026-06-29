import { randomUUID } from 'node:crypto';

type BaseEventProps = {
  eventName: string;
  entityId?: string;
};

abstract class BaseProgressEvent {
  id: string;
  occurredAt: Date;
  abstract eventName: string;
  entityId?: string;

  protected constructor(props: BaseEventProps) {
    this.id = randomUUID();
    this.occurredAt = new Date();
    this.entityId = props.entityId;
  }
}

export class LessonStartedEvent extends BaseProgressEvent {
  eventName = 'progress.lesson.started';

  constructor(
    public readonly props: {
      userId: string;
      courseId: string;
      lessonId: string;
    },
  ) {
    super({ eventName: 'progress.lesson.started', entityId: props.lessonId });
  }
}

export class LessonViewedEvent extends BaseProgressEvent {
  eventName = 'progress.lesson.viewed';

  constructor(
    public readonly props: {
      userId: string;
      courseId: string;
      lessonId: string;
      viewedAt: string;
    },
  ) {
    super({ eventName: 'progress.lesson.viewed', entityId: props.lessonId });
  }
}

export class LessonProgressUpdatedEvent extends BaseProgressEvent {
  eventName = 'progress.lesson.progress_updated';

  constructor(
    public readonly props: {
      userId: string;
      courseId: string;
      lessonId: string;
      watchedSeconds: number;
      lastPosition: number;
      completed: boolean;
    },
  ) {
    super({
      eventName: 'progress.lesson.progress_updated',
      entityId: props.lessonId,
    });
  }
}

export class LessonCompletedEvent extends BaseProgressEvent {
  eventName = 'progress.lesson.completed';

  constructor(
    public readonly props: {
      userId: string;
      courseId: string;
      lessonId: string;
      watchedSeconds: number;
      completedAt: string;
    },
  ) {
    super({ eventName: 'progress.lesson.completed', entityId: props.lessonId });
  }
}

export class CourseCompletedEvent extends BaseProgressEvent {
  eventName = 'progress.course.completed';

  constructor(
    public readonly props: {
      userId: string;
      courseId: string;
      completedAt: string;
    },
  ) {
    super({ eventName: 'progress.course.completed', entityId: props.courseId });
  }
}

