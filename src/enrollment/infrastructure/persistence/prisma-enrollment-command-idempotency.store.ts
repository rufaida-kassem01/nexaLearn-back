import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  EnrollmentCommandIdempotencyPort,
  EnrollmentIdempotencyBeginResult,
} from '../../application/ports/enrollment-command-idempotency.port';

@Injectable()
export class PrismaEnrollmentCommandIdempotencyStore extends EnrollmentCommandIdempotencyPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async tryBegin(
    key: string,
    requestFingerprint: string,
    ttlSeconds: number,
  ): Promise<EnrollmentIdempotencyBeginResult> {
    const now = Date.now();
    const expiresAt = new Date(now + ttlSeconds * 1000);

    const existing = await this.prisma.enrollmentCommandIdempotency.findUnique({
      where: { key },
    });
    if (existing) {
      if (existing.expiresAt.getTime() <= now) {
        await this.prisma.enrollmentCommandIdempotency
          .delete({ where: { key } })
          .catch(() => {});
      } else {
        if (existing.requestFingerprint !== requestFingerprint) {
          return { kind: 'conflict' };
        }
        const body = existing.response as Record<string, unknown>;
        if (body?.__pending === true) {
          return { kind: 'replay', response: null };
        }
        return { kind: 'replay', response: existing.response };
      }
    }

    try {
      await this.prisma.enrollmentCommandIdempotency.create({
        data: {
          key,
          requestFingerprint,
          response: { __pending: true } as unknown as Prisma.InputJsonValue,
          expiresAt,
        },
      });
      return { kind: 'new' };
    } catch {
      const row = await this.prisma.enrollmentCommandIdempotency.findUnique({
        where: { key },
      });
      if (!row || row.expiresAt.getTime() <= now) {
        return { kind: 'new' };
      }
      if (row.requestFingerprint !== requestFingerprint) {
        return { kind: 'conflict' };
      }
      const body = row.response as Record<string, unknown>;
      if (body?.__pending === true) {
        return { kind: 'replay', response: null };
      }
      return { kind: 'replay', response: row.response };
    }
  }

  async complete(
    key: string,
    requestFingerprint: string,
    response: unknown,
    ttlSeconds: number,
  ): Promise<void> {
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    await this.prisma.enrollmentCommandIdempotency.update({
      where: { key },
      data: {
        response: response as Prisma.InputJsonValue,
        requestFingerprint,
        expiresAt,
      },
    });
  }
}

@Injectable()
export class PrismaEnrollmentIdempotencyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByKey(key: string): Promise<{
    id: string;
    idempotencyKey: string;
    requestFingerprint: string;
    response: object;
    expiresAt: Date;
    createdAt: Date;
  } | null> {
    const row = await this.prisma.enrollmentCommandIdempotency.findUnique({
      where: { key },
    });
    if (!row) return null;
    return {
      id: row.key,
      idempotencyKey: row.key,
      requestFingerprint: row.requestFingerprint,
      response: row.response as object,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
    };
  }

  async store(
    key: string,
    fingerprint: string,
    response: object,
    expiresAt: Date,
  ): Promise<void> {
    await this.prisma.enrollmentCommandIdempotency.upsert({
      where: { key },
      create: {
        key,
        requestFingerprint: fingerprint,
        response: response as Prisma.InputJsonValue,
        expiresAt,
      },
      update: {
        requestFingerprint: fingerprint,
        response: response as Prisma.InputJsonValue,
        expiresAt,
      },
    });
  }

  async cleanup(): Promise<void> {
    await this.prisma.enrollmentCommandIdempotency.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
  }
}
