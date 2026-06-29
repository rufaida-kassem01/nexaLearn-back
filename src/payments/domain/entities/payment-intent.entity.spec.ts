import { PaymentStatus } from '@prisma/client';
import { PaymentIntentEntity } from './payment-intent.entity';

function make(status: PaymentStatus) {
  return new PaymentIntentEntity({
    id: 'pi_local',
    userId: 'u1',
    courseId: 1n,
    amount: 1000,
    currency: 'usd',
    status,
    provider: 'stripe',
    providerRef: null,
    expiresAt: new Date('2026-01-02T00:00:00.000Z'),
    paidAt: null,
    failedAt: null,
    refundedAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  });
}

describe('PaymentIntentEntity', () => {
  it('valid transitions: CREATED -> PENDING -> SUCCEEDED', () => {
    const pi = make(PaymentStatus.CREATED);
    pi.markPending(new Date('2026-01-01T00:00:01.000Z'));
    expect(pi.status).toBe(PaymentStatus.PENDING);
    pi.markSucceeded('stripe_pi_1', new Date('2026-01-01T00:00:02.000Z'));
    expect(pi.status).toBe(PaymentStatus.SUCCEEDED);
    expect(pi.providerRef).toBe('stripe_pi_1');
  });

  it('cannot refund before success', () => {
    const pi = make(PaymentStatus.PENDING);
    expect(() => pi.markRefunded('stripe_pi_1')).toThrow(
      'PaymentIntent can only be refunded after success.',
    );
  });

  it('cannot succeed twice (idempotent)', () => {
    const pi = make(PaymentStatus.SUCCEEDED);
    pi.providerRef = 'stripe_pi_1';
    pi.markSucceeded('stripe_pi_1');
    expect(pi.status).toBe(PaymentStatus.SUCCEEDED);
  });
});

