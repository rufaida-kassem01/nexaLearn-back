import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';

let pg: PostgreSqlContainer | null = null;
let redis: RedisContainer | null = null;

export async function startTestContainers(): Promise<boolean> {
  // If you want to force these tests to run only when Docker is available,
  // set RUN_TESTCONTAINERS=1 in your env/CI.
  if (process.env.RUN_TESTCONTAINERS !== '1') return false;

  try {
    pg = await new PostgreSqlContainer('postgres:16-alpine').start();
    redis = await new RedisContainer('redis:7-alpine').start();
  } catch {
    pg = null;
    redis = null;
    return false;
  }

  process.env.DATABASE_URL = pg.getConnectionUri();
  process.env.REDIS_URL = `redis://${redis.getHost()}:${redis.getMappedPort(6379)}`;
  process.env.JWT_ACCESS_SECRET =
    process.env.JWT_ACCESS_SECRET ?? 'test-access-secret';
  process.env.JWT_REFRESH_SECRET =
    process.env.JWT_REFRESH_SECRET ?? 'test-refresh-secret';
  process.env.JWT_ACCESS_TTL = process.env.JWT_ACCESS_TTL ?? '5m';
  process.env.JWT_REFRESH_TTL = process.env.JWT_REFRESH_TTL ?? '30d';

  return true;
}

export async function stopTestContainers() {
  await redis?.stop();
  await pg?.stop();
  redis = null;
  pg = null;
}
