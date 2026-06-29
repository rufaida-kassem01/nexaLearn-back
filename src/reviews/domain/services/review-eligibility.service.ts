import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';

export type ReviewEligibility =
  | { allowed: true }
  | { allowed: false; reason: 'NOT_ENROLLED' | 'ENROLLMENT_NOT_ACTIVE' };

/**
 * Pure decision: only learners with an ACTIVE enrollment may review.
 * PENDING (not yet paid/captured), CANCELLED and REFUNDED are rejected —
 * REFUNDED in particular closes the "refund to erase access then review" vector.
 *
 * No I/O: the enrollment status is fetched by the use-case via EnrollmentAccessPort
 * and passed in, keeping this trivially unit-testable.
 */
export function checkReviewEligibility(
  enrollmentStatus: EnrollmentStatus | null,
): ReviewEligibility {
  if (enrollmentStatus === null) {
    return { allowed: false, reason: 'NOT_ENROLLED' };
  }
  if (enrollmentStatus === EnrollmentStatus.ACTIVE) {
    return { allowed: true };
  }
  return { allowed: false, reason: 'ENROLLMENT_NOT_ACTIVE' };
}
