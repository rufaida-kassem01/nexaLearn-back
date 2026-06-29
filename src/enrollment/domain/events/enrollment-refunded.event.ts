import { EnrollmentDomainEvent } from './enrollment-domain-event';

export class EnrollmentRefundedEvent extends EnrollmentDomainEvent {
  readonly eventName = 'enrollment.refunded';

  constructor(
    readonly payload: {
      enrollmentId: string;
      userId: string;
      courseId: bigint;
    },
  ) {
    super();
  }
}
