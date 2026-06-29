import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { PAYMENT_INTENT_REPOSITORY } from '../../domain/repositories/tokens';
import { PaymentIntentRepository } from '../../domain/repositories/payment-intent.repository';

@Injectable()
export class PaymentExpirationService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentExpirationService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(PAYMENT_INTENT_REPOSITORY) private readonly intents: PaymentIntentRepository,
  ) {}

  onModuleInit(): void {
    const intervalMs = Number(process.env.PAYMENT_EXPIRATION_INTERVAL_MS ?? '60000');
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    const now = new Date();
    const expired = await this.intents.findExpiredPending(now);
    for (const intent of expired) {
      await this.intents.runInTransaction(async (tx) => {
        const locked = await this.intents.findByIdForUpdate(intent.id, tx);
        if (!locked || locked.status !== PaymentStatus.PENDING) return;
        locked.markFailed(locked.providerRef ?? locked.id, now);
        await this.intents.save(locked, tx);
        this.logger.warn(`payment_expired id=${locked.id} expiresAt=${locked.expiresAt.toISOString()}`);
      });
    }
  }
}
