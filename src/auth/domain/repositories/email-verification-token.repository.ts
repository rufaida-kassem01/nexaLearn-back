import { Prisma } from '@prisma/client';

export const EMAIL_VERIFICATION_TOKEN_REPOSITORY = Symbol(
  'EMAIL_VERIFICATION_TOKEN_REPOSITORY',
);

export type EmailVerificationTokenRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
};

export type CreateEmailVerificationTokenInput = {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
};

export abstract class EmailVerificationTokenRepository {
  abstract runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;

  abstract create(
    input: CreateEmailVerificationTokenInput,
    tx?: Prisma.TransactionClient,
  ): Promise<EmailVerificationTokenRecord>;

  abstract findByHash(
    hash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<EmailVerificationTokenRecord | null>;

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
