import { randomUUID } from 'node:crypto';

export abstract class EnrollmentDomainEvent {
  readonly id: string = randomUUID();
  readonly occurredAt: Date = new Date();
  abstract readonly eventName: string;
}
