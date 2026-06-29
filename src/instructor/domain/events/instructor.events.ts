import { randomUUID } from 'node:crypto';

export class InstructorApplicationSubmittedEvent {
  readonly id: string;
  readonly occurredAt: Date;
  readonly eventName = 'InstructorApplicationSubmitted';

  constructor(
    public readonly props: {
      applicationId: string;
      userId: string;
      email: string;
      username: string;
      submittedAt: string;
    },
  ) {
    this.id = randomUUID();
    this.occurredAt = new Date();
  }
}

export class InstructorApplicationApprovedEvent {
  readonly id: string;
  readonly occurredAt: Date;
  readonly eventName = 'InstructorApplicationApproved';

  constructor(
    public readonly props: {
      applicationId: string;
      userId: string;
      email: string;
      username: string;
      approvedAt: string;
      approvedBy: string;
    },
  ) {
    this.id = randomUUID();
    this.occurredAt = new Date();
  }
}

export class InstructorApplicationRejectedEvent {
  readonly id: string;
  readonly occurredAt: Date;
  readonly eventName = 'InstructorApplicationRejected';

  constructor(
    public readonly props: {
      applicationId: string;
      userId: string;
      email: string;
      username: string;
      rejectedAt: string;
      rejectedBy: string;
      rejectionReason: string;
    },
  ) {
    this.id = randomUUID();
    this.occurredAt = new Date();
  }
}
