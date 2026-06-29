import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PAYMENT_INTENT_REPOSITORY } from '../../domain/repositories/tokens';
import { PaymentIntentRepository } from '../../domain/repositories/payment-intent.repository';

@Injectable()
export class GetPaymentStatusUseCase {
  constructor(
    @Inject(PAYMENT_INTENT_REPOSITORY) private readonly intents: PaymentIntentRepository,
  ) {}

  async execute(input: { paymentIntentId: string; userId: string }): Promise<{
    id: string;
    status: string;
    amount: number;
    currency: string;
    createdAt: Date;
    paidAt: Date | null;
    refundedAt: Date | null;
  }> {
    const intent = await this.intents.findById(input.paymentIntentId);
    if (!intent) throw new NotFoundException('PaymentIntent not found.');
    if (intent.userId !== input.userId) throw new ForbiddenException('You do not own this payment.');
    return {
      id: intent.id,
      status: intent.status,
      amount: intent.amount,
      currency: intent.currency,
      createdAt: intent.createdAt,
      paidAt: intent.paidAt,
      refundedAt: intent.refundedAt,
    };
  }
}
