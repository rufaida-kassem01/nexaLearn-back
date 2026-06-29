import { SetMetadata } from '@nestjs/common';

export const ENROLLMENT_IDEMPOTENT = 'enrollmentIdempotent';

export type EnrollmentIdempotentScope = 'enroll' | 'confirm-payment';

export const EnrollmentIdempotent = (scope: EnrollmentIdempotentScope) =>
  SetMetadata(ENROLLMENT_IDEMPOTENT, scope);
