import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EventRegistry } from '../../../common/events/event-registry';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { EnrollmentEventBus } from '../../application/ports/enrollment-event-bus.port';
import type { EnrollmentDomainEvent } from '../../domain/events/enrollment-domain-event';
import type { EnrollmentEventHandler } from '../../application/ports/enrollment-event-bus.port';

@Injectable()
export class InProcessEnrollmentEventBus extends EnrollmentEventBus {
  constructor(
    private readonly outboxPublisher: OutboxPublisher,
    private readonly registry: EventRegistry,
  ) {
    super();
  }

  register(eventName: string, handler: EnrollmentEventHandler): void {
    this.registry.registerCallback(eventName, handler as any);
  }

  async publishAll(
    events: EnrollmentDomainEvent[],
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    await this.outboxPublisher.publishMany(events as any, tx);
  }
}
