const BLOCKED_KEYS = new Set(
  [
    'password',
    'passwordhash',
    'password_hash',
    'token',
    'refreshtoken',
    'refresh_token',
    'accesstoken',
    'access_token',
    'authorization',
    'cookie',
    'cookies',
    'secret',
    'apikey',
    'api_key',
    'jwt',
    'bearer',
    'creditcard',
    'credit_card',
    'cvv',
    'ssn',
  ].map((k) => k.toLowerCase()),
);

const STRING_MAX = 2000;
const MAX_DEPTH = 6;
const MAX_KEYS = 64;

function isBlockedKey(key: string): boolean {
  return BLOCKED_KEYS.has(key.toLowerCase());
}

/**
 * Produces a JSON-safe object suitable for `AuditLog.metadata`.
 * Strips known sensitive keys and truncates long strings.
 */
export function sanitizeAuditMetadata(
  input: Record<string, unknown> | null | undefined,
): Record<string, unknown> | undefined {
  if (input == null) return undefined;
  const out = sanitizeValue(input, 0) as Record<string, unknown> | undefined;
  if (!out || Object.keys(out).length === 0) return undefined;
  return out;
}

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value.length > STRING_MAX ? value.slice(0, STRING_MAX) : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 32).map((v) => sanitizeValue(v, depth + 1));
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const entries = Object.entries(obj).slice(0, MAX_KEYS);
    const next: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      if (isBlockedKey(k)) continue;
      next[k] = sanitizeValue(v, depth + 1);
    }
    return next;
  }
  return String(value);
}
