export interface EventEnvelope {
  id: string;
  eventName: string;
  occurredAt: string;
  entityId?: string;
  [key: string]: unknown;
}

export interface EventHandler {
  eventName: string;
  handle(payload: EventEnvelope): Promise<void>;
}
