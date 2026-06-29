import type { EnrollmentDomainEvent } from '../../domain/events/enrollment-domain-event';
import { Prisma } from '@prisma/client';

export type EnrollmentEventHandler = (event: EnrollmentDomainEvent) => Promise<void>;

export abstract class EnrollmentEventBus {
  abstract register(eventName: string, handler: EnrollmentEventHandler): void;

  abstract publishAll(
    events: EnrollmentDomainEvent[],
    tx?: Prisma.TransactionClient,
  ): Promise<void>;
}

export const ENROLLMENT_EVENT_BUS = Symbol('ENROLLMENT_EVENT_BUS');
