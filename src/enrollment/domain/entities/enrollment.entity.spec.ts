import { EnrollmentEntity, EnrollmentStatus } from './enrollment.entity';
import { InvalidEnrollmentTransitionException, EnrollmentNotActiveException } from '../exceptions/enrollment.exceptions';

describe('EnrollmentEntity', () => {
  const pendingProps = (overrides: Record<string, unknown> = {}) => ({
    id: null,
    userId: 'u',
    courseId: 1n,
    status: EnrollmentStatus.PENDING,
    activatedAt: null,
    cancelledAt: null,
    refundedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });

  const persistedActive = () =>
    new EnrollmentEntity({
      id: 'e1',
      userId: 'u1',
      courseId: 9n,
      status: EnrollmentStatus.ACTIVE,
      activatedAt: new Date(),
      cancelledAt: null,
      refundedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

  it('createPending starts in PENDING without id', () => {
    const e = new EnrollmentEntity(pendingProps());
    expect(e.status).toBe(EnrollmentStatus.PENDING);
    expect(e.id).toBeNull();
  });

  it('confirmPaymentFromPending moves to ACTIVE', () => {
    const e = new EnrollmentEntity(pendingProps());
    const activated = e.activate();
    expect(activated.status).toBe(EnrollmentStatus.ACTIVE);
    expect(activated.activatedAt).toBeTruthy();
  });

  it('confirmPayment throws when not pending', () => {
    const e = persistedActive();
    expect(() => e.activate()).toThrow(InvalidEnrollmentTransitionException);
  });

  it('cancelFromPendingOrActive works from PENDING', () => {
    const e = new EnrollmentEntity(pendingProps());
    const cancelled = e.cancel();
    expect(cancelled.status).toBe(EnrollmentStatus.CANCELLED);
  });

  it('cancelFromPendingOrActive works from ACTIVE', () => {
    const e = persistedActive();
    const cancelled = e.cancel();
    expect(cancelled.status).toBe(EnrollmentStatus.CANCELLED);
  });

  it('cancel throws from REFUNDED', () => {
    const e = new EnrollmentEntity({
      id: 'e',
      userId: 'u',
      courseId: 1n,
      status: EnrollmentStatus.REFUNDED,
      activatedAt: new Date(),
      cancelledAt: null,
      refundedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(() => e.cancel()).toThrow(InvalidEnrollmentTransitionException);
  });

  it('refundFromActive moves to REFUNDED', () => {
    const e = persistedActive();
    const refunded = e.refund();
    expect(refunded.status).toBe(EnrollmentStatus.REFUNDED);
  });

  it('refund throws when not ACTIVE', () => {
    const e = new EnrollmentEntity(pendingProps());
    expect(() => e.refund()).toThrow(EnrollmentNotActiveException);
  });
});
