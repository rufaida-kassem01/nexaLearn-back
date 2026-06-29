import { Injectable } from '@nestjs/common';
import { EventEnvelope, EventHandler } from './event-handler.interface';

@Injectable()
export class EventRegistry {
  private readonly handlers = new Map<string, EventHandler[]>();

  register(handler: EventHandler): void {
    const arr = this.handlers.get(handler.eventName) ?? [];
    arr.push(handler);
    this.handlers.set(handler.eventName, arr);
  }

  registerCallback(
    eventName: string,
    callback: (event: EventEnvelope) => Promise<void> | void,
  ): void {
    this.register({
      eventName,
      handle: async (event) => {
        await callback(event);
      },
    });
  }

  getHandlers(eventName: string): EventHandler[] {
    return this.handlers.get(eventName) ?? [];
  }
}
