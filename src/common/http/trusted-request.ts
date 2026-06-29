import type { Request } from 'express';

const USER_AGENT_MAX = 512;

/**
 * Client IP derived from Express after `trust proxy` is configured in bootstrap.
 * Do not trust raw `X-Forwarded-For` from the client when `req.ip` is unset — only
 * the socket address is used as a last resort.
 */
export function trustedClientIp(req: Request): string | null {
  const ip = req.ip ?? req.socket?.remoteAddress ?? null;
  if (!ip) return null;
  return normalizeIp(ip);
}

function normalizeIp(ip: string): string {
  if (ip.startsWith('::ffff:')) return ip.slice(7);
  return ip;
}

export function trustedUserAgent(req: Request): string | null {
  const ua = req.headers['user-agent'];
  if (typeof ua !== 'string' || !ua.trim()) return null;
  const t = ua.trim();
  return t.length > USER_AGENT_MAX ? t.slice(0, USER_AGENT_MAX) : t;
}
