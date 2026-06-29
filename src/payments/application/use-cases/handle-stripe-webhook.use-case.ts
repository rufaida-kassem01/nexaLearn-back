import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PaymentStatus, Prisma, TransactionType } from '@prisma/client';
import { STRIPE_CLIENT, StripeClientPort } from '../ports/stripe.client';
import { PAYMENT_INTENT_REPOSITORY } from '../../domain/repositories/tokens';
import { PaymentIntentRepository } from '../../domain/repositories/payment-intent.repository';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';

@Injectable()
export class HandleStripeWebhookUseCase {
  private readonly logger = new Logger(HandleStripeWebhookUseCase.name);

  constructor(
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClientPort,
    @Inject(PAYMENT_INTENT_REPOSITORY) private readonly intents: PaymentIntentRepository,
  ) {}

  async execute(input: { rawBody: Buffer; signature: string | undefined }): Promise<{ received: true }> {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) throw new Error('STRIPE_WEBHOOK_SECRET is required');
    if (!input.signature) throw new BadRequestException('Missing Stripe-Signature header.');

    let event: any;
    try {
      event = this.stripe.constructWebhookEvent({
        payload: input.rawBody,
        signature: input.signature,
        webhookSecret: secret,
      }) as any;
    } catch {
      throw new BadRequestException('Invalid Stripe webhook signature.');
    }

    const providerRef = this.extractProviderRef(event);
    let fallbackMetadata:
      | {
          paymentIntentId: string;
          userId: string;
          courseId: string;
        }
      | undefined;
    if (event.type === 'charge.refunded' && providerRef) {
      const stripePi = await this.stripe.retrievePaymentIntent({ paymentIntentId: providerRef });
      fallbackMetadata = {
        paymentIntentId: String(stripePi.metadata.paymentIntentId ?? ''),
        userId: String(stripePi.metadata.userId ?? ''),
        courseId: String(stripePi.metadata.courseId ?? ''),
      };
    }

    await this.intents.runInTransaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'StripeWebhook',
      });
      if (!ok) return;

      if (
        event.type !== 'payment_intent.succeeded' &&
        event.type !== 'payment_intent.payment_failed' &&
        event.type !== 'payment_intent.canceled' &&
        event.type !== 'charge.refunded'
      ) {
        return;
      }

      if (!providerRef) return;

      const row = await this.intents.findByProviderRefForUpdate(providerRef, tx);
      if (!row) throw new NotFoundException('PaymentIntent not found for providerRef.');

      const metadata = this.extractMetadata(event, fallbackMetadata);
      this.assertMetadataMatches(metadata, row);

      if (event.type === 'payment_intent.succeeded') {
        if (row.status !== PaymentStatus.SUCCEEDED) {
          row.markSucceeded(providerRef, new Date());
          const saved = await this.intents.save(row, tx);
          await this.insertLedger(tx, {
            userId: saved.userId,
            courseId: saved.courseId,
            amount: saved.amount,
            currency: saved.currency,
            type: TransactionType.CHARGE,
            providerRef,
          });
        }
        return;
      }

      if (event.type === 'charge.refunded') {
        if (row.status === PaymentStatus.SUCCEEDED) {
          row.markRefunded(providerRef, new Date());
          const saved = await this.intents.save(row, tx);
          await this.insertLedger(tx, {
            userId: saved.userId,
            courseId: saved.courseId,
            amount: saved.amount,
            currency: saved.currency,
            type: TransactionType.REFUND,
            providerRef,
          });
        }
        return;
      }

      if (
        event.type === 'payment_intent.payment_failed' ||
        event.type === 'payment_intent.canceled'
      ) {
        row.markFailed(providerRef, new Date());
        await this.intents.save(row, tx);
      }
    });

    this.logger.log(`stripe_webhook_processed type=${event.type} id=${event.id}`);
    return { received: true };
  }

  private extractProviderRef(event: any): string {
    if (event.type === 'charge.refunded') {
      return String(event.data?.object?.payment_intent ?? '');
    }
    return String(event.data?.object?.id ?? '');
  }

  private extractMetadata(
    event: any,
    fallback?: {
      paymentIntentId: string;
      userId: string;
      courseId: string;
    },
  ): {
    paymentIntentId: string;
    userId: string;
    courseId: string;
  } {
    const meta = (event.data?.object?.metadata ?? {}) as Record<string, string | undefined>;
    return {
      paymentIntentId: String(meta.paymentIntentId ?? fallback?.paymentIntentId ?? ''),
      userId: String(meta.userId ?? fallback?.userId ?? ''),
      courseId: String(meta.courseId ?? fallback?.courseId ?? ''),
    };
  }

  private assertMetadataMatches(
    metadata: { paymentIntentId: string; userId: string; courseId: string },
    row: { id: string; userId: string; courseId: bigint },
  ): void {
    if (!metadata.paymentIntentId || !metadata.userId || !metadata.courseId) {
      this.logger.warn(`stripe_webhook_metadata_missing paymentIntentId=${row.id}`);
      throw new BadRequestException('Missing payment metadata.');
    }
    if (metadata.paymentIntentId !== row.id) {
      this.logger.warn(`stripe_webhook_metadata_mismatch paymentIntentId=${row.id} field=paymentIntentId`);
      throw new BadRequestException('paymentIntentId metadata mismatch.');
    }
    if (metadata.userId !== row.userId) {
      this.logger.warn(`stripe_webhook_metadata_mismatch paymentIntentId=${row.id} field=userId`);
      throw new BadRequestException('userId metadata mismatch.');
    }
    if (metadata.courseId !== row.courseId.toString()) {
      this.logger.warn(`stripe_webhook_metadata_mismatch paymentIntentId=${row.id} field=courseId`);
      throw new BadRequestException('courseId metadata mismatch.');
    }
  }

  private async insertLedger(
    tx: Prisma.TransactionClient,
    input: {
      userId: string;
      courseId: bigint;
      amount: number;
      currency: string;
      type: TransactionType;
      providerRef: string;
    },
  ): Promise<void> {
    try {
      await tx.transaction.create({
        data: {
          userId: input.userId,
          courseId: input.courseId,
          amount: input.amount,
          currency: input.currency,
          type: input.type,
          providerRef: input.providerRef,
        },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
    }
  }
}

