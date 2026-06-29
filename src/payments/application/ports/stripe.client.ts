export abstract class StripeClientPort {
  abstract createPaymentIntent(input: {
    amount: number;
    currency: string;
    metadata: Record<string, string>;
  }): Promise<{ id: string; clientSecret: string }>;

  abstract createRefund(input: {
    paymentIntentId: string;
    reason?: string;
  }): Promise<{ id: string }>;

  abstract retrievePaymentIntent(input: {
    paymentIntentId: string;
  }): Promise<{
    id: string;
    status: string;
    clientSecret: string | null;
    metadata: Record<string, string | undefined>;
  }>;

  abstract constructWebhookEvent(input: {
    payload: Buffer;
    signature: string;
    webhookSecret: string;
  }): unknown;
}

export const STRIPE_CLIENT = Symbol('STRIPE_CLIENT');

