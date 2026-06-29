import { EnrollmentDomainEvent } from './enrollment-domain-event';

export class EnrollmentCreatedEvent extends EnrollmentDomainEvent {
  readonly eventName = 'enrollment.created';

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
