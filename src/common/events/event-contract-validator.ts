import { Logger } from '@nestjs/common';

const logger = new Logger('EventContractValidator');

type Schema = Record<string, 'string' | 'isoDate' | 'number' | 'boolean'>;

export function validateEventProps(props: unknown, schema: Schema): { valid: boolean; reason?: string } {
  if (!props || typeof props !== 'object') return { valid: false, reason: 'props must be an object' };
  const p = props as Record<string, unknown>;

  for (const [key, t] of Object.entries(schema)) {
    const v = p[key];
    if (v === undefined || v === null) return { valid: false, reason: `missing required prop: ${key}` };
    switch (t) {
      case 'string':
        if (typeof v !== 'string') return { valid: false, reason: `prop ${key} must be string` };
        break;
      case 'number':
        if (typeof v !== 'number') return { valid: false, reason: `prop ${key} must be number` };
        break;
      case 'boolean':
        if (typeof v !== 'boolean') return { valid: false, reason: `prop ${key} must be boolean` };
        break;
      case 'isoDate': {
        if (typeof v !== 'string') return { valid: false, reason: `prop ${key} must be ISO date string` };
        const time = Date.parse(v as string);
        if (Number.isNaN(time)) return { valid: false, reason: `prop ${key} must be valid ISO date` };
        break;
      }
      default:
        return { valid: false, reason: `unsupported schema type ${t}` };
    }
  }
  return { valid: true };
}

export function warnInvalidEvent(eventName: string, reason: string): void {
  logger.warn(`Invalid event payload for ${eventName}: ${reason}`);
}
