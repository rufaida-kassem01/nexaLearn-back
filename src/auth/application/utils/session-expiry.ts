import { ConfigService } from '@nestjs/config';

/** Best-effort absolute session expiry from `JWT_REFRESH_TTL` (supports `Nd` day suffix). */
export function sessionExpiryFromRefreshTtl(
  config: ConfigService,
): Date | null {
  const ttl = (config.get<string>('JWT_REFRESH_TTL') ?? '30d').trim();
  const m = /^(\d+)d$/i.exec(ttl);
  if (!m) return null;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + Number(m[1]));
  return d;
}
