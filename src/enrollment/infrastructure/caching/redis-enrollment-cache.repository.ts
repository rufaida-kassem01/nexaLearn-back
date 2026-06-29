import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { RedisProvider } from '../../../auth/infrastructure/redis/redis.provider';
import { EnrollmentEntity, EnrollmentStatus } from '../../domain/entities/enrollment.entity';
import {
  CreateEnrollmentData,
  EnrollmentRepository,
} from '../../domain/repositories/enrollment.repository';
import { PrismaEnrollmentRepository } from '../persistence/prisma-enrollment.repository';

type CachedPayload = {
  id: string;
  userId: string;
  courseId: string;
  status: EnrollmentStatus;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class RedisEnrollmentCacheRepository extends EnrollmentRepository {
  private readonly redis: Redis;
  private readonly ttlSeconds: number;

  constructor(
    private readonly inner: PrismaEnrollmentRepository,
    redisProvider: RedisProvider,
    config: ConfigService,
  ) {
    super();
    this.redis = redisProvider.getClient();
    // short TTL by default for read-through cache (30 seconds)
    this.ttlSeconds = Number(config.get<string>('ENROLLMENT_REDIS_CACHE_TTL_SECONDS') ?? 30);
  }

  private cacheKey(userId: string, courseId: bigint): string {
    // simple short-lived key format: userId:courseId
    return `${userId}:${courseId.toString()}`;
  }

  private serialize(e: EnrollmentEntity): CachedPayload {
    return {
      id: e.id!,
      userId: e.userId,
      courseId: e.courseId.toString(),
      status: e.status,
      activatedAt: e.activatedAt?.toISOString() ?? null,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    };
  }

  private deserialize(raw: string): EnrollmentEntity {
    const p = JSON.parse(raw) as CachedPayload;
    return new EnrollmentEntity({
      id: p.id,
      userId: p.userId,
      courseId: BigInt(p.courseId),
      status: p.status,
      activatedAt: p.activatedAt ? new Date(p.activatedAt) : null,
      cancelledAt: null,
      refundedAt: null,
      createdAt: new Date(p.createdAt),
      updatedAt: new Date(p.updatedAt),
    });
  }

  async invalidate(userId: string, courseId: bigint): Promise<void> {
    await this.redis.del(this.cacheKey(userId, courseId));
  }

  async create(data: CreateEnrollmentData): Promise<EnrollmentEntity> {
    const created = await this.inner.create(data);
    await this.invalidate(created.userId, created.courseId);
    return created;
  }

  async findById(id: string): Promise<EnrollmentEntity | null> {
    return this.inner.findById(id);
  }

  async findByUserAndCourse(
    userId: string,
    courseId: bigint,
  ): Promise<EnrollmentEntity | null> {
    const k = this.cacheKey(userId, courseId);
    const cached = await this.redis.get(k);
    if (cached) {
      return this.deserialize(cached);
    }
    const row = await this.inner.findByUserAndCourse(userId, courseId);
    if (row?.id) {
      await this.redis.set(k, JSON.stringify(this.serialize(row)), 'EX', this.ttlSeconds);
    }
    return row;
  }

  async findAllByUser(userId: string): Promise<EnrollmentEntity[]> {
    return this.inner.findAllByUser(userId);
  }

  async exists(
    userId: string,
    courseId: bigint,
  ): Promise<boolean> {
    const found = await this.findByUserAndCourse(userId, courseId);
    return found != null;
  }

  async findActiveByUser(userId: string, courseId: bigint): Promise<boolean> {
    return this.inner.findActiveByUser(userId, courseId);
  }

  async save(enrollment: EnrollmentEntity): Promise<EnrollmentEntity> {
    const saved = await this.inner.save(enrollment);
    await this.invalidate(saved.userId, saved.courseId);
    return saved;
  }
}
