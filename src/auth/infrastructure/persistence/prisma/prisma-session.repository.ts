import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../prisma/prisma.service';
import { SessionRepository } from '../../../domain/repositories/session.repository';
import type { CreateSessionInput } from '../../../domain/repositories/session.repository';
import { Session } from '../../../domain/entities/session.entity';

function mapSession(row: {
  id: string;
  userId: string;
  refreshTokenHash: string;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
}) {
  return new Session(
    row.id,
    row.userId,
    row.refreshTokenHash,
    row.revokedAt,
    row.createdAt,
    row.updatedAt,
    row.ipAddress,
    row.userAgent,
  );
}

@Injectable()
export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateSessionInput): Promise<Session> {
    const row = await this.prisma.session.create({
      data: {
        userId: input.userId,
        refreshTokenHash: input.refreshTokenHash,
        userAgent: input.userAgent ?? undefined,
        ipAddress: input.ipAddress ?? undefined,
        deviceFingerprint: input.deviceFingerprint ?? undefined,
        expiresAt: input.expiresAt ?? undefined,
      },
    });
    return mapSession(row);
  }

  async findById(id: string): Promise<Session | null> {
    const row = await this.prisma.session.findUnique({ where: { id } });
    if (!row) return null;
    return mapSession(row);
  }

  async updateRefreshTokenHash(input: {
    sessionId: string;
    refreshTokenHash: string;
  }): Promise<void> {
    await this.prisma.session.update({
      where: { id: input.sessionId },
      data: {
        refreshTokenHash: input.refreshTokenHash,
        lastActiveAt: new Date(),
      },
    });
  }

  async revokeSession(sessionId: string, revokedAt: Date): Promise<void> {
    await this.prisma.session.update({
      where: { id: sessionId },
      data: { revokedAt },
    });
  }

  async revokeAllForUser(userId: string, revokedAt: Date): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId },
      data: { revokedAt },
    });
  }
}
