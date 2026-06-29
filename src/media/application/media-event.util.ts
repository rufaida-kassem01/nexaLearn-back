/**
 * Domain events carry typed members but no index signature; OutboxPublisher
 * expects a loose record. Same widening the certificate/progress handlers do.
 */
export function toOutboxEvent(event: {
  id: string;
  eventName: string;
}): { id: string; eventName: string; [key: string]: unknown } {
  return event as unknown as { id: string; eventName: string; [key: string]: unknown };
}
