export interface DomainEvent {
  id: string;
  occurredAt: Date;
  eventName: string;
  entityId?: string;
}
