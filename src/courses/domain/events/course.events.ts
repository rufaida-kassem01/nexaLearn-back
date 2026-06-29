import { randomUUID } from 'crypto';
import { DomainEvent } from './domain-event';

abstract class BaseCourseEvent implements DomainEvent {
  id: string;
  occurredAt: Date;
  abstract eventName: string;

  protected constructor() {
    this.id = randomUUID();
    this.occurredAt = new Date();
  }
}

export class ModuleAddedEvent extends BaseCourseEvent {
  eventName = 'courses.module.added';
  entityId: string;

  constructor(
    public readonly courseId: string,
    public readonly moduleOrderIndex: number,
    public readonly moduleTitle: string,
  ) {
    super();
    this.entityId = courseId;
  }
}

export class LessonAddedEvent extends BaseCourseEvent {
  eventName = 'courses.lesson.added';
  entityId: string;

  constructor(
    public readonly courseId: string,
    public readonly moduleId: string,
    public readonly lessonOrderIndex: number,
    public readonly lessonTitle: string,
  ) {
    super();
    this.entityId = courseId;
  }
}

export class CoursePublishedEvent extends BaseCourseEvent {
  eventName = 'courses.published';
  entityId: string;

  constructor(public readonly courseId: string) {
    super();
    this.entityId = courseId;
  }
}

export class CourseRatingUpdatedEvent extends BaseCourseEvent {
  eventName = 'courses.rating.updated';
  entityId: string;

  constructor(
    public readonly props: {
      courseId: string;
      ratingAvg: number;
      ratingCount: number;
    },
  ) {
    super();
    this.entityId = props.courseId;
  }
}
