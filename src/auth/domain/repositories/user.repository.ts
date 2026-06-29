import type { Prisma } from '@prisma/client';
import { User } from '../entities/user.entity';

export type CreateUserInput = {
  username: string;
  email: string;
  passwordHash: string;
  firstName?: string | null;
  lastName?: string | null;
  tenantId?: string | null;
};

export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  create(input: CreateUserInput): Promise<User>;

  /** Role names (e.g. ['STUDENT'] | ['INSTRUCTOR','ADMIN']) for a user. */
  getRoleNames(userId: string): Promise<string[]>;

  touchSuccessfulLogin(userId: string, at: Date): Promise<void>;
  registerFailedPasswordAttempt(
    userId: string,
    options: { maxAttempts: number; lockoutMinutes: number },
  ): Promise<void>;
  appendLoginHistory(entry: {
    userId: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    succeeded: boolean;
    failureReason?: string | null;
  }): Promise<void>;

  markVerified(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;

  updatePassword(
    userId: string,
    passwordHash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;
}
