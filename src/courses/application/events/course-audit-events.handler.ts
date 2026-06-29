import { Injectable, OnModuleInit } from '@nestjs/common';
import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';
import { AuditService } from '../../../audit/audit.service';
import {
  CoursePublishedEvent,
  LessonAddedEvent,
  ModuleAddedEvent,
} from '../../domain/events/course.events';
import { InProcessDomainEventDispatcher } from '../../../events/in-process-domain-event-dispatcher';

@Injectable()
export class CourseAuditEventsHandler implements OnModuleInit {
  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('courses.module.added', (event) =>
      this.onModuleAdded(event as unknown as ModuleAddedEvent),
    );
    this.dispatcher.register('courses.lesson.added', (event) =>
      this.onLessonAdded(event as unknown as LessonAddedEvent),
    );
    this.dispatcher.register('courses.published', (event) =>
      this.onCoursePublished(event as unknown as CoursePublishedEvent),
    );
  }

  private onModuleAdded(event: ModuleAddedEvent): void {
    this.audit.record({
      action: AuditAction.COURSE_MODULE_ADDED,
      entityType: AuditEntityType.COURSE,
      entityId: event.courseId,
      metadata: {
        eventId: event.id,
        moduleOrderIndex: event.moduleOrderIndex,
        moduleTitle: event.moduleTitle,
      },
    });
  }

  private onLessonAdded(event: LessonAddedEvent): void {
    this.audit.record({
      action: AuditAction.COURSE_LESSON_ADDED,
      entityType: AuditEntityType.COURSE,
      entityId: event.courseId,
      metadata: {
        eventId: event.id,
        moduleId: event.moduleId,
        lessonOrderIndex: event.lessonOrderIndex,
        lessonTitle: event.lessonTitle,
      },
    });
  }

  private onCoursePublished(event: CoursePublishedEvent): void {
    this.audit.record({
      action: AuditAction.COURSE_PUBLISHED,
      entityType: AuditEntityType.COURSE,
      entityId: event.courseId,
      metadata: { eventId: event.id },
    });
  }
}
