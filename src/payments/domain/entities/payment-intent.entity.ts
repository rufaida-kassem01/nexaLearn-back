import { PaymentStatus } from '@prisma/client';
import type { DomainEvent } from '../../../events/in-process-domain-event-dispatcher';
import {
  PaymentFailedEvent,
  PaymentRefundProcessedEvent,
  PaymentSucceededEvent,
} from '../events/payment.events';

export type PaymentIntentProps = {
  id: string;
  userId: string;
  courseId: bigint;
  amount: number;
  currency: string;
  status: PaymentStatus;
  provider: 'stripe';
  providerRef: string | null;
  expiresAt: Date;
  paidAt: Date | null;
  failedAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export class PaymentIntentEntity {
  readonly id: string;
  readonly userId: string;
  readonly courseId: bigint;
  readonly amount: number;
  readonly currency: string;
  status: PaymentStatus;
  readonly provider: 'stripe';
  providerRef: string | null;
  expiresAt: Date;
  paidAt: Date | null;
  failedAt: Date | null;
  refundedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  private readonly domainEvents: DomainEvent[] = [];

  constructor(props: PaymentIntentProps) {
    this.id = props.id;
    this.userId = props.userId;
    this.courseId = props.courseId;
    this.amount = props.amount;
    this.currency = props.currency;
    this.status = props.status;
    this.provider = props.provider;
    this.providerRef = props.providerRef;
    this.expiresAt = props.expiresAt;
    this.paidAt = props.paidAt;
    this.failedAt = props.failedAt;
    this.refundedAt = props.refundedAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  markPending(now: Date = new Date()): void {
    if (this.status !== PaymentStatus.CREATED) {
      return;
    }
    this.status = PaymentStatus.PENDING;
    this.updatedAt = now;
  }

  markSucceeded(providerRef: string, now: Date = new Date()): void {
    if (this.status === PaymentStatus.SUCCEEDED) return;
    if (this.status !== PaymentStatus.PENDING && this.status !== PaymentStatus.CREATED) {
      throw new Error('PaymentIntent can only succeed from CREATED or PENDING.');
    }
    this.status = PaymentStatus.SUCCEEDED;
    this.providerRef = providerRef;
    this.paidAt = now;
    this.failedAt = null;
    this.updatedAt = now;
    this.domainEvents.push(
      new PaymentSucceededEvent({
        paymentIntentId: this.id,
        userId: this.userId,
        courseId: this.courseId.toString(),
        amount: this.amount,
        currency: this.currency,
        providerRef,
        occurredAt: now.toISOString(),
      }) as any,
    );
  }

  markFailed(providerRef: string, now: Date = new Date()): void {
    if (this.status === PaymentStatus.FAILED) return;
    if (this.status === PaymentStatus.SUCCEEDED || this.status === PaymentStatus.REFUNDED) {
      return;
    }
    this.status = PaymentStatus.FAILED;
    this.providerRef = providerRef;
    this.failedAt = now;
    this.updatedAt = now;
    this.domainEvents.push(
      new PaymentFailedEvent({
        paymentIntentId: this.id,
        userId: this.userId,
        courseId: this.courseId.toString(),
        providerRef,
        occurredAt: now.toISOString(),
      }) as any,
    );
  }

  markRefunded(providerRef: string, now: Date = new Date()): void {
    if (this.status === PaymentStatus.REFUNDED) return;
    if (this.status !== PaymentStatus.SUCCEEDED) {
      throw new Error('PaymentIntent can only be refunded after success.');
    }
    this.status = PaymentStatus.REFUNDED;
    this.refundedAt = now;
    this.updatedAt = now;
    this.domainEvents.push(
      new PaymentRefundProcessedEvent({
        paymentIntentId: this.id,
        userId: this.userId,
        courseId: this.courseId.toString(),
        providerRef,
        occurredAt: now.toISOString(),
      }) as any,
    );
  }

  pullDomainEvents(): DomainEvent[] {
    const out = [...this.domainEvents];
    this.domainEvents.length = 0;
    return out;
  }
}

