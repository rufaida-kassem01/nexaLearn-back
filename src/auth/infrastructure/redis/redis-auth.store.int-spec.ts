import Redis from 'ioredis';
import {
  parseRefreshTtlToSeconds,
  RedisAuthStore,
} from './redis-auth.store';
import { RedisProvider } from './redis.provider';
import {
  startTestContainers,
  stopTestContainers,
} from '../../../../test/testcontainers.env';
import { ConfigService } from '@nestjs/config';

describe('RedisAuthStore (integration)', () => {
  let provider: RedisProvider;
  let store: RedisAuthStore;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    provider = new RedisProvider(
      new ConfigService({ REDIS_URL: process.env.REDIS_URL }),
    );
    store = new RedisAuthStore(provider);
  });

  afterAll(async () => {
    if (enabled) {
      const client: Redis = provider.getClient();
      await client.quit();
    }
    await stopTestContainers();
  });

  it('detects rotation state transitions', async () => {
    if (!enabled) return;
    await store.registerSession({
      userId: 'u1',
      sessionId: 's1',
      currentRefreshJti: 'j1',
      accessInvalidBeforeMs: null,
      email: 'u1@example.com',
      username: 'u1',
    });

    const status1 = await store.getSessionStatus('s1');
    expect(status1?.currentRefreshJti).toBe('j1');

    await store.rotateRefreshToken({
      sessionId: 's1',
      oldRefreshJti: 'j1',
      newRefreshJti: 'j2',
    });
    const status2 = await store.getSessionStatus('s1');
    expect(status2?.currentRefreshJti).toBe('j2');
  });

  it('registerSession sets a Redis TTL approximately equal to JWT_REFRESH_TTL', async () => {
    if (!enabled) return;

    // Arrange
    const client: Redis = provider.getClient();
    const sessionId = 'ttl-session';
    const expectedTtl = parseRefreshTtlToSeconds(
      process.env.JWT_REFRESH_TTL ?? '30d',
    );

    // Act
    await store.registerSession({
      userId: 'ttl-user',
      sessionId,
      currentRefreshJti: 'ttl-jti',
      accessInvalidBeforeMs: null,
      email: 'ttl-user@example.com',
      username: 'ttl-user',
    });
    const ttl = await client.ttl(`auth:session:${sessionId}`);

    // Assert
    expect(ttl).toBeGreaterThan(0);
    expect(Math.abs(ttl - expectedTtl)).toBeLessThanOrEqual(5);
  });
});
