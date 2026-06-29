import { Injectable } from '@nestjs/common';
import { OutboxStatus, PaymentProvider, PaymentStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { PaymentIntentEntity } from '../../domain/entities/payment-intent.entity';
import { PaymentIntentRepository } from '../../domain/repositories/payment-intent.repository';

@Injectable()
export class PrismaPaymentIntentRepository extends PaymentIntentRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  runInTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async findById(id: string, tx?: Prisma.TransactionClient): Promise<PaymentIntentEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.paymentIntent.findUnique({ where: { id } });
    return row ? this.toEntity(row) : null;
  }

  async findByIdForUpdate(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity | null> {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        user_id: string;
        course_id: bigint;
        amount: number;
        currency: string;
        status: PaymentStatus;
        provider: PaymentProvider;
        provider_ref: string | null;
        expires_at: Date;
        paid_at: Date | null;
        failed_at: Date | null;
        refunded_at: Date | null;
        created_at: Date;
        updated_at: Date;
      }>
    >(Prisma.sql`
      SELECT
        id,
        user_id,
        course_id,
        amount,
        currency,
        status,
        provider,
        provider_ref,
        expires_at,
        paid_at,
        failed_at,
        refunded_at,
        created_at,
        updated_at
      FROM payment_intents
      WHERE id = ${id}
      FOR UPDATE
    `);
    const row = rows[0];
    if (!row) return null;
    return new PaymentIntentEntity({
      id: row.id,
      userId: row.user_id,
      courseId: row.course_id,
      amount: row.amount,
      currency: row.currency,
      status: row.status,
      provider: 'stripe',
      providerRef: row.provider_ref,
      expiresAt: row.expires_at,
      paidAt: row.paid_at,
      failedAt: row.failed_at,
      refundedAt: row.refunded_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  async findByProviderRef(
    providerRef: string,
    tx?: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.paymentIntent.findUnique({ where: { providerRef } });
    return row ? this.toEntity(row) : null;
  }

  async findByProviderRefForUpdate(
    providerRef: string,
    tx: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity | null> {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        user_id: string;
        course_id: bigint;
        amount: number;
        currency: string;
        status: PaymentStatus;
        provider: PaymentProvider;
        provider_ref: string | null;
        expires_at: Date;
        paid_at: Date | null;
        failed_at: Date | null;
        refunded_at: Date | null;
        created_at: Date;
        updated_at: Date;
      }>
    >(Prisma.sql`
      SELECT
        id,
        user_id,
        course_id,
        amount,
        currency,
        status,
        provider,
        provider_ref,
        expires_at,
        paid_at,
        failed_at,
        refunded_at,
        created_at,
        updated_at
      FROM payment_intents
      WHERE provider_ref = ${providerRef}
      FOR UPDATE
    `);
    const row = rows[0];
    if (!row) return null;
    return new PaymentIntentEntity({
      id: row.id,
      userId: row.user_id,
      courseId: row.course_id,
      amount: row.amount,
      currency: row.currency,
      status: row.status,
      provider: 'stripe',
      providerRef: row.provider_ref,
      expiresAt: row.expires_at,
      paidAt: row.paid_at,
      failedAt: row.failed_at,
      refundedAt: row.refunded_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  async findPendingByUserAndCourse(
    userId: string,
    courseId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.paymentIntent.findFirst({
      where: { userId, courseId, status: PaymentStatus.PENDING },
      orderBy: { createdAt: 'desc' },
    });
    return row ? this.toEntity(row) : null;
  }

  async findPendingCreatedSince(
    createdAfter: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity[]> {
    const db = tx ?? this.prisma;
    const rows = await db.paymentIntent.findMany({
      where: { status: PaymentStatus.PENDING, createdAt: { gte: createdAfter } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => this.toEntity(row));
  }

  async findExpiredPending(
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<PaymentIntentEntity[]> {
    const db = tx ?? this.prisma;
    const rows = await db.paymentIntent.findMany({
      where: { status: PaymentStatus.PENDING, expiresAt: { lt: now } },
      orderBy: { expiresAt: 'asc' },
    });
    return rows.map((row) => this.toEntity(row));
  }

  async save(intent: PaymentIntentEntity, tx: Prisma.TransactionClient): Promise<PaymentIntentEntity> {
    const events = intent.pullDomainEvents();

    const updated = await tx.paymentIntent.update({
      where: { id: intent.id },
      data: {
        status: intent.status,
        providerRef: intent.providerRef,
        paidAt: intent.paidAt,
        failedAt: intent.failedAt,
        refundedAt: intent.refundedAt,
      },
    });

    if (events.length) {
      await tx.outboxEvent.createMany({
        data: events.map((event: any) => ({
          id: String(event.id),
          eventName: String(event.eventName),
          payload: event as unknown as Prisma.InputJsonValue,
          status: OutboxStatus.PENDING,
          retries: 0,
        })),
        skipDuplicates: true,
      });
    }

    return this.toEntity(updated);
  }

  private toEntity(row: any): PaymentIntentEntity {
    return new PaymentIntentEntity({
      id: row.id,
      userId: row.userId,
      courseId: row.courseId,
      amount: row.amount,
      currency: row.currency,
      status: row.status,
      provider: 'stripe',
      providerRef: row.providerRef ?? null,
      expiresAt: row.expiresAt,
      paidAt: row.paidAt ?? null,
      failedAt: row.failedAt ?? null,
      refundedAt: row.refundedAt ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}

