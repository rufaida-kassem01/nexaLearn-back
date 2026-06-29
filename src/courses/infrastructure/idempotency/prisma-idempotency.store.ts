import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { IdempotencyStore } from '../../application/services/idempotency-store';

@Injectable()
export class PrismaIdempotencyStore implements IdempotencyStore {
  constructor(private readonly prisma: PrismaService) {}

  async begin(key: string, ttlSeconds: number): Promise<boolean> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    try {
      await this.prisma.idempotencyRecord.create({
        data: {
          key,
          response: { __pending: true } as unknown as Prisma.InputJsonValue,
          expiresAt,
        },
      });
      return true;
    } catch {
      const existing = await this.prisma.idempotencyRecord.findUnique({
        where: { key },
      });
      if (!existing) return false;
      if (existing.expiresAt.getTime() <= Date.now()) {
        await this.prisma.idempotencyRecord.delete({ where: { key } }).catch(() => {});
      }
      return false;
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const row = await this.prisma.idempotencyRecord.findUnique({
      where: { key },
    });
    if (!row) return null;
    if (row.expiresAt.getTime() <= Date.now()) return null;
    const response = row.response as Record<string, unknown>;
    if (response?.__pending === true) return null;
    return row.response as T;
  }

  async complete<T>(key: string, response: T, ttlSeconds: number): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    await this.prisma.idempotencyRecord.upsert({
      where: { key },
      update: {
        response: response as unknown as Prisma.InputJsonValue,
        expiresAt,
      },
      create: {
        key,
        response: response as unknown as Prisma.InputJsonValue,
        expiresAt,
      },
    });
  }
}
