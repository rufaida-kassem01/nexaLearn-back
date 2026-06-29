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

const HANDLER_NAME = 'NotificationEventHandler.onCertificateIssued';

/**
 * Emails the learner a shareable verification link when a certificate is issued
 * (certificate.issued). Exactly-once delivery is guarded by the projection
 * ledger; the email itself is best-effort (the adapter swallows transport
 * errors), so a sent notification is never retried.
 *
 * NOTE: this codebase's Notification context is email-only — there is no
 * notification-persistence table / CreateNotificationUseCase — so this mirrors
 * the existing ReviewNotificationHandler pattern rather than inventing one.
 */
@Injectable()
export class CertificateNotificationHandler implements OnModuleInit {
  private readonly logger = new Logger(CertificateNotificationHandler.name);

  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_EMAIL_ADAPTER)
    private readonly emailAdapter: NotificationEmailAdapter,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('certificate.issued', (e) => this.onCertificateIssued(e));
  }

  private async onCertificateIssued(event: DomainEvent): Promise<void> {
    const props = (event as unknown as { props?: Record<string, unknown> }).props;
    const validation = validateEventProps(props, {
      userId: 'string',
      studentName: 'string',
      courseName: 'string',
      verificationUrl: 'string',
    });
    if (!validation.valid) {
      warnInvalidEvent(event.eventName, validation.reason ?? 'invalid payload');
      return;
    }
    const payload = props as {
      userId: string;
      studentName: string;
      courseName: string;
      verificationUrl: string;
    };

    // Claim first; if already handled, skip without re-sending the email.
    const claimed = await this.prisma.$transaction((tx) =>
      tryBeginProjectionEvent({ tx, eventId: event.id, handlerName: HANDLER_NAME }),
    );
    if (!claimed) return;

    const user = await this.prisma.user.findUnique({
      where: { id: payload.userId },
      select: { email: true },
    });
    if (!user?.email) {
      this.logger.warn(
        `No email for user ${payload.userId}; certificate notification skipped`,
      );
      return;
    }

    // Best-effort email (adapter swallows transport failures).
    await this.emailAdapter.sendCertificateReady(user.email, {
      studentName: payload.studentName,
      courseName: payload.courseName,
      verificationUrl: payload.verificationUrl,
    });
  }
}
