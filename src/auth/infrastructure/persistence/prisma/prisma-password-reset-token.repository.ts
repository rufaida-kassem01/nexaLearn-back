import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import {
  CreatePasswordResetTokenInput,
  PasswordResetTokenRecord,
  PasswordResetTokenRepository,
} from '../../../domain/repositories/password-reset-token.repository';

@Injectable()
export class PrismaPasswordResetTokenRepository
  implements PasswordResetTokenRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async create(
    input: CreatePasswordResetTokenInput,
    tx?: Prisma.TransactionClient,
  ): Promise<PasswordResetTokenRecord> {
    const db = tx ?? this.prisma;
    return db.passwordResetToken.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findByHash(
    hash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PasswordResetTokenRecord | null> {
    const db = tx ?? this.prisma;
    return db.passwordResetToken.findUnique({
      where: { tokenHash: hash },
    });
  }

  async markConsumed(
    id: string,
    consumedAt: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.passwordResetToken.update({
      where: { id },
      data: { consumedAt },
    });
  }

  async deleteAllNonConsumedForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.passwordResetToken.deleteMany({
      where: { userId, consumedAt: null },
    });
  }

  async deleteExpiredForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.passwordResetToken.deleteMany({
      where: { userId, expiresAt: { lt: new Date() } },
    });
  }
}
