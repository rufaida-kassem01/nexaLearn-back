import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import {
  CreateEmailVerificationTokenInput,
  EmailVerificationTokenRecord,
  EmailVerificationTokenRepository,
} from '../../../domain/repositories/email-verification-token.repository';

@Injectable()
export class PrismaEmailVerificationTokenRepository
  implements EmailVerificationTokenRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async create(
    input: CreateEmailVerificationTokenInput,
    tx?: Prisma.TransactionClient,
  ): Promise<EmailVerificationTokenRecord> {
    const db = tx ?? this.prisma;
    return db.emailVerificationToken.create({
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
  ): Promise<EmailVerificationTokenRecord | null> {
    const db = tx ?? this.prisma;
    return db.emailVerificationToken.findUnique({
      where: { tokenHash: hash },
    });
  }

  async markConsumed(
    id: string,
    consumedAt: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.emailVerificationToken.update({
      where: { id },
      data: { consumedAt },
    });
  }

  async deleteAllNonConsumedForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.emailVerificationToken.deleteMany({
      where: { userId, consumedAt: null },
    });
  }

  async deleteExpiredForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.emailVerificationToken.deleteMany({
      where: { userId, expiresAt: { lt: new Date() } },
    });
  }
}
