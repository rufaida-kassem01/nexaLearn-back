import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import { StripeClientPort } from '../../application/ports/stripe.client';

@Injectable()
export class StripeClientAdapter extends StripeClientPort {
  private readonly stripe: any;

  constructor() {
    super();
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) {
      // Fail fast in prod; tests can set env var.
      throw new Error('STRIPE_SECRET_KEY is required');
    }
    this.stripe = new (Stripe as any)(key);
  }

  async createPaymentIntent(input: {
    amount: number;
    currency: string;
    metadata: Record<string, string>;
  }): Promise<{ id: string; clientSecret: string }> {
    const pi = await this.stripe.paymentIntents.create({
      amount: input.amount,
      currency: input.currency,
      metadata: input.metadata,
      automatic_payment_methods: { enabled: true },
    });
    if (!pi.client_secret) {
      throw new Error('Stripe PaymentIntent missing client_secret');
    }
    return { id: pi.id, clientSecret: pi.client_secret };
  }

  async createRefund(input: { paymentIntentId: string; reason?: string }): Promise<{ id: string }> {
    const refund = await this.stripe.refunds.create({
      payment_intent: input.paymentIntentId,
      reason: input.reason,
    });
    return { id: refund.id };
  }

  async retrievePaymentIntent(input: {
    paymentIntentId: string;
  }): Promise<{
    id: string;
    status: string;
    clientSecret: string | null;
    metadata: Record<string, string | undefined>;
  }> {
    const pi = await this.stripe.paymentIntents.retrieve(input.paymentIntentId);
    return {
      id: pi.id,
      status: String(pi.status),
      clientSecret: pi.client_secret ?? null,
      metadata: (pi.metadata ?? {}) as Record<string, string | undefined>,
    };
  }

  constructWebhookEvent(input: { payload: Buffer; signature: string; webhookSecret: string }): unknown {
    return this.stripe.webhooks.constructEvent(input.payload, input.signature, input.webhookSecret);
  }
}

