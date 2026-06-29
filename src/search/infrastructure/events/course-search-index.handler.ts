import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  DomainEvent,
  InProcessDomainEventDispatcher,
} from '../../../events/in-process-domain-event-dispatcher';
import { PrismaService } from '../../../prisma/prisma.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import { IndexCourseUseCase } from '../../application/use-cases/index-course.use-case';

@Injectable()
export class CourseSearchIndexHandler implements OnModuleInit {
  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
    private readonly indexCourseUseCase: IndexCourseUseCase,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('courses.published', (event) =>
      this.onCoursePublished(event),
    );
    this.dispatcher.register('EnrollmentActivated', (event) =>
      this.onEnrollmentActivated(event),
    );
    this.dispatcher.register('enrollment.activated', (event) =>
      this.onEnrollmentActivated(event),
    );
    this.dispatcher.register('courses.rating.updated', (event) =>
      this.onRatingUpdated(event),
    );
  }

  private async onCoursePublished(event: DomainEvent): Promise<void> {
    const courseId = this.getCourseId(event);
    if (courseId == null) return;

    await this.indexCourseUseCase.execute(courseId, {
      eventId: event.id,
      handlerName: 'CourseSearchIndexHandler.onCoursePublished',
    });
  }

  private async onEnrollmentActivated(event: DomainEvent): Promise<void> {
    const courseId = this.getCourseId(event);
    if (courseId == null) return;

    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'CourseSearchIndexHandler.onEnrollmentActivated',
      });
      if (!ok) return;

      await tx.courseSearchIndex.updateMany({
        where: { courseId },
        data: { enrollmentCount: { increment: 1 } },
      });
    });
  }

  private async onRatingUpdated(event: DomainEvent): Promise<void> {
    const courseId = this.getCourseId(event);
    if (courseId == null) return;

    const props = (event as unknown as { props?: { ratingAvg?: number } }).props;
    const ratingAvg =
      props && typeof props.ratingAvg === 'number' ? props.ratingAvg : null;

    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'CourseSearchIndexHandler.onRatingUpdated',
      });
      if (!ok) return;

      await tx.courseSearchIndex.updateMany({
        where: { courseId },
        data: { ratingAvg },
      });
    });
  }

  private getCourseId(event: DomainEvent): bigint | null {
    const source = event as unknown as {
      courseId?: string | bigint;
      entityId?: string;
      props?: { courseId?: string | bigint };
      payload?: { courseId?: string | bigint };
    };
    const raw =
      source.courseId ??
      source.props?.courseId ??
      source.payload?.courseId ??
      source.entityId;

    if (raw == null) return null;
    try {
      return BigInt(raw);
    } catch {
      return null;
    }
  }
}
