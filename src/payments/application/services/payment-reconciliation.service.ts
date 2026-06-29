import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PaymentStatus, Prisma, TransactionType } from '@prisma/client';
import { STRIPE_CLIENT, StripeClientPort } from '../ports/stripe.client';
import { PAYMENT_INTENT_REPOSITORY } from '../../domain/repositories/tokens';
import { PaymentIntentRepository } from '../../domain/repositories/payment-intent.repository';

@Injectable()
export class PaymentReconciliationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentReconciliationService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(PAYMENT_INTENT_REPOSITORY) private readonly intents: PaymentIntentRepository,
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClientPort,
  ) {}

  onModuleInit(): void {
    const intervalMs = Number(process.env.PAYMENT_RECONCILIATION_INTERVAL_MS ?? '60000');
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    const lookbackHours = Number(process.env.PAYMENT_RECONCILIATION_LOOKBACK_HOURS ?? '48');
    const from = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);
    const pending = await this.intents.findPendingCreatedSince(from);

    for (const intent of pending) {
      if (!intent.providerRef) continue;
      const remote = await this.stripe.retrievePaymentIntent({
        paymentIntentId: intent.providerRef,
      });
      if (remote.status === 'succeeded' && intent.status !== PaymentStatus.SUCCEEDED) {
        this.logger.warn(
          `payment_reconcile_mismatch id=${intent.id} local=${intent.status} stripe=${remote.status}`,
        );
        await this.intents.runInTransaction(async (tx) => {
          const locked = await this.intents.findByIdForUpdate(intent.id, tx);
          if (!locked || locked.status === PaymentStatus.SUCCEEDED) return;
          locked.markSucceeded(intent.providerRef!, new Date());
          const saved = await this.intents.save(locked, tx);
          await this.insertLedger(tx, {
            userId: saved.userId,
            courseId: saved.courseId,
            amount: saved.amount,
            currency: saved.currency,
            providerRef: intent.providerRef!,
          });
        });
      }

      if (
        (remote.status === 'canceled' || remote.status === 'requires_payment_method') &&
        intent.status !== PaymentStatus.FAILED
      ) {
        this.logger.warn(
          `payment_reconcile_mismatch id=${intent.id} local=${intent.status} stripe=${remote.status}`,
        );
        await this.intents.runInTransaction(async (tx) => {
          const locked = await this.intents.findByIdForUpdate(intent.id, tx);
          if (!locked || locked.status === PaymentStatus.FAILED) return;
          locked.markFailed(intent.providerRef!, new Date());
          await this.intents.save(locked, tx);
        });
      }
    }
  }

  private async insertLedger(
    tx: Prisma.TransactionClient,
    input: {
      userId: string;
      courseId: bigint;
      amount: number;
      currency: string;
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
          providerRef: input.providerRef,
          type: TransactionType.CHARGE,
        },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
    }
  }
}
