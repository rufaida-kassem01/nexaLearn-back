import { Prisma } from '@prisma/client';
import { PaymentIntentEntity } from '../entities/payment-intent.entity';

export abstract class PaymentIntentRepository {
  abstract runInTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>;
  abstract findById(id: string, tx?: Prisma.TransactionClient): Promise<PaymentIntentEntity | null>;
  abstract findByIdForUpdate(id: string, tx: Prisma.TransactionClient): Promise<PaymentIntentEntity | null>;
  abstract findByProviderRef(
    providerRef: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity | null>;
  abstract findByProviderRefForUpdate(
    providerRef: string,
    tx: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity | null>;
  abstract findPendingByUserAndCourse(
    userId: string,
    courseId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity | null>;
  abstract findPendingCreatedSince(
    createdAfter: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity[]>;
  abstract findExpiredPending(now: Date, tx?: Prisma.TransactionClient): Promise<PaymentIntentEntity[]>;
  abstract save(intent: PaymentIntentEntity, tx: Prisma.TransactionClient): Promise<PaymentIntentEntity>;
}

