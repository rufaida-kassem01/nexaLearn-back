import { Injectable } from '@nestjs/common';
import { Prisma, RoleName, type User as UserRow } from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { User } from '../../../domain/entities/user.entity';
import type { CreateUserInput } from '../../../domain/repositories/user.repository';
import { UserRepository } from '../../../domain/repositories/user.repository';

function mapUser(row: UserRow) {
  return new User(
    row.id,
    row.username,
    row.email,
    row.passwordHash,
    row.isActive,
    row.isVerified,
    row.isDeleted,
    row.lockedUntil,
    row.failedLoginAttempts,
    row.firstName,
    row.lastName,
    row.createdAt,
    row.updatedAt,
    row.lastLoginAt,
  );
}

@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.prisma.user.findFirst({
      where: { email, isDeleted: false },
    });
    return row ? mapUser(row) : null;
  }

  async findByUsername(username: string): Promise<User | null> {
    const row = await this.prisma.user.findFirst({
      where: { username: username.toLowerCase(), isDeleted: false },
    });
    return row ? mapUser(row) : null;
  }

  async findById(id: string): Promise<User | null> {
    const row = await this.prisma.user.findFirst({
      where: { id, isDeleted: false },
    });
    return row ? mapUser(row) : null;
  }

  async create(input: CreateUserInput): Promise<User> {
    const row = await this.prisma.user.create({
      data: {
        username: input.username.toLowerCase(),
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        firstName: input.firstName ?? undefined,
        lastName: input.lastName ?? undefined,
        tenantId: input.tenantId ?? undefined,
        userRoles: {
          create: {
            role: { connect: { name: RoleName.STUDENT } },
          },
        },
      },
    });
    return mapUser(row);
  }

  async getRoleNames(userId: string): Promise<string[]> {
    const rows = await this.prisma.userRole.findMany({
      where: { userId },
      select: { role: { select: { name: true } } },
    });
    return rows.map((r) => r.role.name as string);
  }

  async touchSuccessfulLogin(userId: string, at: Date): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        lastLoginAt: at,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
  }

  async registerFailedPasswordAttempt(
    userId: string,
    options: { maxAttempts: number; lockoutMinutes: number },
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: userId } });
      if (!u) return;
      const next = u.failedLoginAttempts + 1;
      const lockUntil =
        next >= options.maxAttempts
          ? new Date(Date.now() + options.lockoutMinutes * 60_000)
          : u.lockedUntil;
      await tx.user.update({
        where: { id: userId },
        data: {
          failedLoginAttempts: next,
          lockedUntil: lockUntil,
        },
      });
    });
  }

  async markVerified(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.user.update({
      where: { id: userId },
      data: { isVerified: true },
    });
  }

  async updatePassword(
    userId: string,
    passwordHash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
  }

  async appendLoginHistory(entry: {
    userId: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    succeeded: boolean;
    failureReason?: string | null;
  }): Promise<void> {
    await this.prisma.loginHistory.create({
      data: {
        userId: entry.userId,
        ipAddress: entry.ipAddress ?? undefined,
        userAgent: entry.userAgent ?? undefined,
        succeeded: entry.succeeded,
        failureReason: entry.failureReason ?? undefined,
      },
    });
  }
}
