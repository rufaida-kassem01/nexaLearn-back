import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { STRIPE_CLIENT, StripeClientPort } from '../ports/stripe.client';

@Injectable()
export class RequestRefundUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClientPort,
  ) {}

  async execute(input: { userId: string; paymentIntentId: string }): Promise<{ refundRequested: boolean }> {
    const pi = await this.prisma.paymentIntent.findUnique({ where: { id: input.paymentIntentId } });
    if (!pi) throw new NotFoundException('PaymentIntent not found.');
    if (pi.userId !== input.userId) throw new ForbiddenException('You do not own this payment.');
    if (!pi.providerRef) throw new NotFoundException('Payment provider reference not found.');

    // DO NOT update state here. Webhook is source-of-truth.
    await this.stripe.createRefund({ paymentIntentId: pi.providerRef });
    return { refundRequested: true };
  }
}

