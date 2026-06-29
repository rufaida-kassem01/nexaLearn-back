import { EnrollmentDomainEvent } from './enrollment-domain-event';

export class EnrollmentActivatedEvent extends EnrollmentDomainEvent {
  readonly eventName = 'enrollment.activated';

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
