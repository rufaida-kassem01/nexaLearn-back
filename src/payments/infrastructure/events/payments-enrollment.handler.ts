import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import {
  InProcessDomainEventDispatcher,
  DomainEvent,
} from '../../../events/in-process-domain-event-dispatcher';
import { CreateAndActivatePaidEnrollmentUseCase } from '../../../enrollment/application/use-cases/create-and-activate-paid-enrollment.use-case';
import { EnrollmentPaymentOrchestrator } from '../../../enrollment/application/services/enrollment-payment-orchestrator.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PaymentsEnrollmentHandler implements OnModuleInit {
  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly createAndActivatePaidEnrollment: CreateAndActivatePaidEnrollmentUseCase,
    private readonly enrollmentOrchestrator: EnrollmentPaymentOrchestrator,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('payments.succeeded', (e) =>
      this.onPaymentSucceeded(e),
    );
    this.dispatcher.register('payments.refund_processed', (e) =>
      this.onRefundProcessed(e),
    );
  }

  private readonly logger = new Logger(PaymentsEnrollmentHandler.name);

  private async onPaymentSucceeded(event: DomainEvent): Promise<void> {
    const props = (event as any).props as {
      userId: string;
      courseId: string;
      occurredAt: string;
    };
    // validate contract
    const { validateEventProps, warnInvalidEvent } = await Promise.resolve(
      require('../../../common/events/event-contract-validator'),
    );
    const v = validateEventProps(props, {
      userId: 'string',
      courseId: 'string',
      occurredAt: 'isoDate',
    });
    if (!v.valid) {
      warnInvalidEvent(event.eventName, v.reason ?? 'invalid payload');
      return;
    }

    const courseId = BigInt(props.courseId);
    await this.createAndActivatePaidEnrollment
      .execute({
        eventId: event.id,
        userId: props.userId,
        courseId,
        paidAt: new Date(props.occurredAt),
        performedBy: 'system',
      })
      .catch((err) => {
        this.logger.warn(
          'Payment success handling failed',
          err?.message ?? err,
        );
      });
  }

  private async onRefundProcessed(event: DomainEvent): Promise<void> {
    const props = (event as any).props as { userId: string; courseId: string };
    const { validateEventProps, warnInvalidEvent } = await Promise.resolve(
      require('../../../common/events/event-contract-validator'),
    );
    const v = validateEventProps(props, {
      userId: 'string',
      courseId: 'string',
    });
    if (!v.valid) {
      warnInvalidEvent(event.eventName, v.reason ?? 'invalid payload');
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'PaymentsEnrollmentHandler.onRefundProcessed',
      });
      if (!ok) return;
    });
    const courseId = BigInt(props.courseId);
    await this.enrollmentOrchestrator
      .handlePaymentFailed({
        userId: props.userId,
        courseId,
      })
      .catch((err) => {
        this.logger.warn(
          'Payment failure handling failed',
          err?.message ?? err,
        );
      });
  }
}
