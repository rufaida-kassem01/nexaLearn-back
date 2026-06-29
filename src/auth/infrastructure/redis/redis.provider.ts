import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Redis provider with optional connectivity.
 * If REDIS_URL is not configured, provides a no-op mock Redis instance.
 */
@Injectable()
export class RedisProvider {
  private readonly logger = new Logger(RedisProvider.name);
  private readonly client: Redis;
  private readonly isEnabled: boolean;

  constructor(config: ConfigService) {
    const url = config.get<string>('REDIS_URL');
    this.isEnabled = !!url;

    if (this.isEnabled && url) {
      this.logger.log('Redis enabled with URL:', url ? '***' : 'undefined');
      this.client = new Redis(url);
      this.client.on('error', (err) => {
        this.logger.error('Redis connection error:', err.message);
      });
    } else {
      this.logger.warn('Redis disabled (REDIS_URL not set); using no-op mock');
      this.client = this.createNoOpRedis();
    }
  }

  getClient(): Redis {
    return this.client;
  }

  isRedisEnabled(): boolean {
    return this.isEnabled;
  }

  /**
   * Creates a no-op mock Redis instance for when Redis is not available.
   * Methods return empty/falsy values suitable for cache misses.
   */
  private createNoOpRedis(): any {
    return {
      get: async () => null,
      set: async () => 'OK',
      del: async () => 0,
      exists: async () => 0,
      incr: async () => 1,
      expire: async () => 0,
      setex: async () => 'OK',
      getex: async () => null,
      hget: async () => null,
      hset: async () => 0,
      hdel: async () => 0,
      hgetall: async () => ({}),
      lpush: async () => 0,
      lpop: async () => null,
      rpush: async () => 0,
      rpop: async () => null,
      llen: async () => 0,
      sadd: async () => 0,
      smembers: async () => [],
      srem: async () => 0,
      zadd: async () => 0,
      zrange: async () => [],
      zrem: async () => 0,
      ping: async () => 'PONG',
      flushdb: async () => 'OK',
      flushall: async () => 'OK',
      on: () => null,
      once: () => null,
      off: () => null,
      emit: () => false,
    };
  }
}
