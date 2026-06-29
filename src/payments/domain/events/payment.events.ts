import { randomUUID } from 'node:crypto';

abstract class BasePaymentEvent {
  id: string;
  occurredAt: Date;
  abstract eventName: string;
  entityId?: string;

  protected constructor(entityId?: string) {
    this.id = randomUUID();
    this.occurredAt = new Date();
    this.entityId = entityId;
  }
}

export class PaymentSucceededEvent extends BasePaymentEvent {
  eventName = 'payments.succeeded';
  constructor(
    public readonly props: {
      paymentIntentId: string;
      userId: string;
      courseId: string;
      amount: number;
      currency: string;
      providerRef: string;
      occurredAt: string;
    },
  ) {
    super(props.paymentIntentId);
  }
}

export class PaymentFailedEvent extends BasePaymentEvent {
  eventName = 'payments.failed';
  constructor(
    public readonly props: {
      paymentIntentId: string;
      userId: string;
      courseId: string;
      providerRef: string;
      occurredAt: string;
    },
  ) {
    super(props.paymentIntentId);
  }
}

export class PaymentRefundProcessedEvent extends BasePaymentEvent {
  eventName = 'payments.refund_processed';
  constructor(
    public readonly props: {
      paymentIntentId: string;
      userId: string;
      courseId: string;
      providerRef: string;
      occurredAt: string;
    },
  ) {
    super(props.paymentIntentId);
  }
}

