import { Prisma } from '@prisma/client';

export const PASSWORD_RESET_TOKEN_REPOSITORY = Symbol(
  'PASSWORD_RESET_TOKEN_REPOSITORY',
);

export type PasswordResetTokenRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
};

export type CreatePasswordResetTokenInput = {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
};

export abstract class PasswordResetTokenRepository {
  abstract runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;

  abstract create(
    input: CreatePasswordResetTokenInput,
    tx?: Prisma.TransactionClient,
  ): Promise<PasswordResetTokenRecord>;

  abstract findByHash(
    hash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PasswordResetTokenRecord | null>;

  abstract markConsumed(
    id: string,
    consumedAt: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;

  abstract deleteAllNonConsumedForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;

  abstract deleteExpiredForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void>;
}
