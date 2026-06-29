import { EnrollmentDomainEvent } from './enrollment-domain-event';

export class EnrollmentCancelledEvent extends EnrollmentDomainEvent {
  readonly eventName = 'enrollment.cancelled';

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
