import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisProvider } from '../../auth/infrastructure/redis/redis.provider';
import { ENROLLMENT_REPOSITORY } from '../domain/repositories/tokens';
import { RedisEnrollmentCacheRepository } from './caching/redis-enrollment-cache.repository';
import {
  PrismaEnrollmentCommandIdempotencyStore,
  PrismaEnrollmentIdempotencyRepository,
} from './persistence/prisma-enrollment-command-idempotency.store';
import { PrismaEnrollmentRepository } from './persistence/prisma-enrollment.repository';

export const enrollmentInfrastructureProviders: Provider[] = [
  PrismaEnrollmentRepository,
  PrismaEnrollmentCommandIdempotencyStore,
  PrismaEnrollmentIdempotencyRepository,
  {
    provide: ENROLLMENT_REPOSITORY,
    useFactory: (
      inner: PrismaEnrollmentRepository,
      redis: RedisProvider,
      config: ConfigService,
    ) => new RedisEnrollmentCacheRepository(inner, redis, config),
    inject: [PrismaEnrollmentRepository, RedisProvider, ConfigService],
  },
];
