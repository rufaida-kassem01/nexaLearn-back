import { Injectable, OnModuleInit } from '@nestjs/common';
import {
  DomainEvent,
  InProcessDomainEventDispatcher,
} from '../../../events/in-process-domain-event-dispatcher';
import { RecalculateCourseRatingUseCase } from '../../application/use-cases/recalculate-course-rating.use-case';

const RATING_AFFECTING_EVENTS = [
  'reviews.review.created',
  'reviews.review.rating_changed',
  'reviews.review.retracted',
] as const;

/**
 * Reacts to rating-affecting review events by recomputing the course rating.
 * Exactly-once is guaranteed by RecalculateCourseRatingUseCase via the
 * ProjectionEventLedger (unique eventId+handlerName).
 */
@Injectable()
export class ReviewProjectionHandler implements OnModuleInit {
  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly recalculate: RecalculateCourseRatingUseCase,
  ) {}

  onModuleInit(): void {
    for (const eventName of RATING_AFFECTING_EVENTS) {
      this.dispatcher.register(eventName, (event) => this.onRatingEvent(event));
    }
  }

  private async onRatingEvent(event: DomainEvent): Promise<void> {
    const courseId = this.getCourseId(event);
    if (courseId == null) return;

    await this.recalculate.execute(courseId, {
      eventId: event.id,
      handlerName: 'ReviewProjectionHandler.onRatingEvent',
    });
  }

  private getCourseId(event: DomainEvent): bigint | null {
    const source = event as unknown as {
      props?: { courseId?: string | bigint };
      payload?: { props?: { courseId?: string | bigint } };
    };
    const raw = source.props?.courseId ?? source.payload?.props?.courseId;
    if (raw == null) return null;
    try {
      return BigInt(raw);
    } catch {
      return null;
    }
  }
}
