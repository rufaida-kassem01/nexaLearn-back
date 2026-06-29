import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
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
import {
  NOTIFICATION_EMAIL_ADAPTER,
  NotificationEmailAdapter,
} from '../../application/ports/notification-email.adapter';

const HANDLER_NAME = 'ReviewNotificationHandler.onReviewCreated';

/**
 * Sends the course instructor an email when a learner posts a review.
 * Exactly-once delivery is guarded by the ProjectionEventLedger; the email
 * itself is best-effort (the adapter swallows transport errors, matching the
 * auth email adapter), so a sent notification is never retried.
 */
@Injectable()
export class ReviewNotificationHandler implements OnModuleInit {
  private readonly logger = new Logger(ReviewNotificationHandler.name);

  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_EMAIL_ADAPTER)
    private readonly email: NotificationEmailAdapter,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('reviews.review.created', (event) =>
      this.onReviewCreated(event),
    );
  }

  private async onReviewCreated(event: DomainEvent): Promise<void> {
    const props = (event as unknown as { props?: Record<string, unknown> }).props;
    const validation = validateEventProps(props, {
      courseId: 'string',
      rating: 'number',
    });
    if (!validation.valid) {
      warnInvalidEvent(event.eventName, validation.reason ?? 'invalid payload');
      return;
    }
    const payload = props as { courseId: string; rating: number; title?: string | null };

    // Claim the event first; if already handled, skip without re-sending email.
    const claimed = await this.prisma.$transaction((tx) =>
      tryBeginProjectionEvent({ tx, eventId: event.id, handlerName: HANDLER_NAME }),
    );
    if (!claimed) return;

    const contact = await this.resolveInstructorContact(BigInt(payload.courseId));
    if (!contact) {
      this.logger.warn(
        `No instructor contact resolved for course ${payload.courseId}; notification skipped`,
      );
      return;
    }

    await this.email.sendNewReviewToInstructor({
      to: contact.email,
      instructorName: contact.name,
      courseTitle: contact.courseTitle,
      rating: payload.rating,
      reviewTitle: payload.title ?? null,
    });
  }

  private async resolveInstructorContact(
    courseId: bigint,
  ): Promise<{ email: string; name: string; courseTitle: string } | null> {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { title: true, instructorId: true },
    });
    if (!course) return null;

    // Established convention: course.instructorId.toString() === users.id.
    const instructor = await this.prisma.user.findUnique({
      where: { id: course.instructorId.toString() },
      select: { email: true, username: true, firstName: true },
    });
    if (!instructor?.email) return null;

    return {
      email: instructor.email,
      name: instructor.firstName ?? instructor.username,
      courseTitle: course.title,
    };
  }
}
