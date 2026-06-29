import { Injectable } from '@nestjs/common';
import { EventEnvelope } from '../common/events/event-handler.interface';
import { EventRegistry } from '../common/events/event-registry';

export type DomainEvent = EventEnvelope & {
  id: string;
  occurredAt: string;
  eventName: string;
  entityId?: string;
};

export type DomainEventHandler = (event: DomainEvent) => Promise<void> | void;

@Injectable()
export class InProcessDomainEventDispatcher {
  constructor(private readonly registry: EventRegistry) {}

  register(eventName: string, handler: DomainEventHandler): void {
    this.registry.registerCallback(eventName, handler);
  }

  async dispatch(events: DomainEvent[]): Promise<void> {
    for (const event of events) {
      const handlers = this.registry.getHandlers(event.eventName);
      for (const handler of handlers) {
        await handler.handle(event);
      }
    }
  }
}

