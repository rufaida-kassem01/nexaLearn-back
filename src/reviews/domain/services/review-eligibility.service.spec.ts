import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { checkReviewEligibility } from './review-eligibility.service';

describe('checkReviewEligibility', () => {
  it('allows ACTIVE enrollments', () => {
    expect(checkReviewEligibility(EnrollmentStatus.ACTIVE)).toEqual({ allowed: true });
  });

  it('rejects a missing enrollment as NOT_ENROLLED', () => {
    expect(checkReviewEligibility(null)).toEqual({
      allowed: false,
      reason: 'NOT_ENROLLED',
    });
  });

  it.each([
    EnrollmentStatus.PENDING,
    EnrollmentStatus.CANCELLED,
    EnrollmentStatus.REFUNDED,
  ])('rejects %s as ENROLLMENT_NOT_ACTIVE', (status) => {
    expect(checkReviewEligibility(status)).toEqual({
      allowed: false,
      reason: 'ENROLLMENT_NOT_ACTIVE',
    });
  });
});
