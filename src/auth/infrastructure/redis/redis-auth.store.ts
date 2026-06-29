import { Injectable } from '@nestjs/common';
import { RedisProvider } from './redis.provider';
import { AuthStore, SessionStatus } from './types';

const DEFAULT_REFRESH_TTL_SECONDS = 30 * 24 * 3600;

export function parseRefreshTtlToSeconds(ttl: string): number {
  const match = /^(\d+)d$/.exec(ttl.trim());
  if (!match) return DEFAULT_REFRESH_TTL_SECONDS;

  const days = Number(match[1]);
  if (!Number.isSafeInteger(days) || days <= 0) {
    return DEFAULT_REFRESH_TTL_SECONDS;
  }
  return days * 24 * 3600;
}

/**
 * Redis model:
 * - `auth:session:{sid}` -> JSON string: { userId, email, username, currentRefreshJti, revoked }
 * - `auth:user:sessions:{uid}` -> set of sessionIds (for bulk revocation)
 * - `auth:user:accessInvalidBefore:{uid}` -> epoch ms (access tokens with iat*1000 < this are invalid)
 *
 * Rotation logic:
 * - On refresh: require `payload.jti === currentRefreshJti` from `auth:session:{sid}`
 * - If mismatch => reuse detected => revoke all sessions for user (set revoked true on each `auth:session:{sid}`)
 */
@Injectable()
export class RedisAuthStore implements AuthStore {
  constructor(private readonly redisProvider: RedisProvider) {}

  private get redis() {
    return this.redisProvider.getClient();
  }

  private sessionKey(sessionId: string) {
    return `auth:session:${sessionId}`;
  }

  private userSessionsKey(userId: string) {
    return `auth:user:sessions:${userId}`;
  }

  private accessInvalidBeforeKey(userId: string) {
    return `auth:user:accessInvalidBefore:${userId}`;
  }

  private refreshTtlSeconds(): number {
    return parseRefreshTtlToSeconds(process.env.JWT_REFRESH_TTL ?? '30d');
  }

  async registerSession(input: {
    userId: string;
    sessionId: string;
    currentRefreshJti: string;
    accessInvalidBeforeMs: number | null;
    email: string;
    username: string;
  }): Promise<void> {
    const status: SessionStatus = {
      userId: input.userId,
      email: input.email,
      username: input.username,
      currentRefreshJti: input.currentRefreshJti,
      revoked: false,
    };
    await this.redis.set(
      this.sessionKey(input.sessionId),
      JSON.stringify(status),
      'EX',
      this.refreshTtlSeconds(),
    );
    await this.redis.sadd(this.userSessionsKey(input.userId), input.sessionId);
  }

  async getSessionStatus(sessionId: string): Promise<SessionStatus | null> {
    const raw = await this.redis.get(this.sessionKey(sessionId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as SessionStatus;
    } catch {
      return null;
    }
  }

  async rotateRefreshToken(input: {
    sessionId: string;
    oldRefreshJti: string;
    newRefreshJti: string;
  }): Promise<void> {
    const status = await this.getSessionStatus(input.sessionId);
    if (!status || status.revoked) return;
    // Only rotate if the old is current (protect against race).
    if (status.currentRefreshJti !== input.oldRefreshJti) return;
    status.currentRefreshJti = input.newRefreshJti;
    await this.redis.set(
      this.sessionKey(input.sessionId),
      JSON.stringify(status),
      'EX',
      this.refreshTtlSeconds(),
    );
  }

  async revokeSession(sessionId: string, _nowMs: number): Promise<void> {
    const status = await this.getSessionStatus(sessionId);
    if (!status) return;
    status.revoked = true;
    await this.redis.set(
      this.sessionKey(sessionId),
      JSON.stringify(status),
      'EX',
      this.refreshTtlSeconds(),
    );
  }

  async revokeAllSessionsForUser(userId: string, nowMs: number): Promise<void> {
    await this.invalidateAccessForUser(userId, nowMs);

    const sessionIds = await this.redis.smembers(this.userSessionsKey(userId));
    if (!sessionIds.length) return;

    const pipeline = this.redis.pipeline();
    for (const sid of sessionIds) {
      pipeline.get(this.sessionKey(sid));
    }
    const results = await pipeline.exec();
    if (!results) return;

    const pipeline2 = this.redis.pipeline();
    for (let i = 0; i < sessionIds.length; i++) {
      const sid = sessionIds[i];
      const [, raw] = results[i] ?? [];
      if (!raw || typeof raw !== 'string') continue;
      try {
        const status = JSON.parse(raw) as SessionStatus;
        status.revoked = true;
        pipeline2.set(
          this.sessionKey(sid),
          JSON.stringify(status),
          'EX',
          this.refreshTtlSeconds(),
        );
      } catch {
        // ignore
      }
    }
    await pipeline2.exec();
  }

  async invalidateAccessForUser(
    userId: string,
    invalidBeforeMs: number,
  ): Promise<void> {
    await this.redis.set(
      this.accessInvalidBeforeKey(userId),
      String(invalidBeforeMs),
    );
  }

  async getAccessInvalidBeforeMs(userId: string): Promise<number | null> {
    const raw = await this.redis.get(this.accessInvalidBeforeKey(userId));
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
}
