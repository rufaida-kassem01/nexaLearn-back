import {
  INestApplication,
  ValidationPipe,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { PaymentsController } from '../src/payments/presentation/payments.controller';
import { CreatePaymentIntentUseCase } from '../src/payments/application/use-cases/create-payment-intent.use-case';
import { RequestRefundUseCase } from '../src/payments/application/use-cases/request-refund.use-case';
import { HandleStripeWebhookUseCase } from '../src/payments/application/use-cases/handle-stripe-webhook.use-case';
import { GetPaymentStatusUseCase } from '../src/payments/application/use-cases/get-payment-status.use-case';

describe('Payments (e2e) — backend-only endpoints', () => {
  let app: INestApplication;

  const createIntent = { execute: jest.fn() };
  const refund = { execute: jest.fn() };
  const webhook = { execute: jest.fn() };
  const getStatus = { execute: jest.fn() };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [PaymentsController],
      providers: [
        { provide: CreatePaymentIntentUseCase, useValue: createIntent },
        { provide: RequestRefundUseCase, useValue: refund },
        { provide: HandleStripeWebhookUseCase, useValue: webhook },
        { provide: GetPaymentStatusUseCase, useValue: getStatus },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          if (!req.headers.authorization) throw new UnauthorizedException();
          req.user = { sub: 'user-1' };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    createIntent.execute.mockResolvedValue({
      paymentIntentId: 'pi_123',
      clientSecret: 'secret_abc',
      isFree: false,
    });
    refund.execute.mockResolvedValue({ refundId: 'ref_123', status: 'succeeded' });
    getStatus.execute.mockResolvedValue({
      id: 'pi_123',
      status: 'succeeded',
      amount: 2999,
      currency: 'usd',
    });
    webhook.execute.mockResolvedValue({ received: true });
  });

  describe('POST /payments/intent', () => {
    it('201 — creates a payment intent', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/payments/intent')
        .set('Authorization', 'Bearer token')
        .send({ courseId: '101' })
        .expect(201);

      expect(body.paymentIntentId).toBe('pi_123');
      expect(body.clientSecret).toBe('secret_abc');
      expect(createIntent.execute).toHaveBeenCalledWith({
        userId: 'user-1',
        courseId: BigInt(101),
      });
    });

    it('400 — rejects non-numeric courseId', () =>
      request(app.getHttpServer())
        .post('/payments/intent')
        .set('Authorization', 'Bearer token')
        .send({ courseId: 'abc' })
        .expect(400));

    it('401 — rejects without Authorization', () =>
      request(app.getHttpServer())
        .post('/payments/intent')
        .send({ courseId: '101' })
        .expect(401));
  });

  describe('GET /payments/:id', () => {
    it('200 — returns payment status', async () => {
      const { body } = await request(app.getHttpServer())
        .get('/payments/pi_123')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.id).toBe('pi_123');
      expect(body.status).toBe('succeeded');
      expect(getStatus.execute).toHaveBeenCalledWith({
        paymentIntentId: 'pi_123',
        userId: 'user-1',
      });
    });

    it('401 — rejects without Authorization', () =>
      request(app.getHttpServer())
        .get('/payments/pi_123')
        .expect(401));
  });

  describe('POST /payments/:id/refund', () => {
    it('200 — requests a refund', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/payments/pi_123/refund')
        .set('Authorization', 'Bearer token')
        .send({ reason: 'changed my mind' })
        .expect(201);

      expect(body.refundId).toBe('ref_123');
      expect(refund.execute).toHaveBeenCalledWith({
        userId: 'user-1',
        paymentIntentId: 'pi_123',
      });
    });

    it('401 — rejects without Authorization', () =>
      request(app.getHttpServer())
        .post('/payments/pi_123/refund')
        .send({ reason: 'test' })
        .expect(401));
  });

  describe('POST /payments/webhook', () => {
    it('200 — processes Stripe webhook', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/payments/webhook')
        .set('stripe-signature', 'sig_abc')
        .send(Buffer.from(JSON.stringify({ type: 'payment_intent.succeeded' })))
        .expect(201);

      expect(body.received).toBe(true);
      expect(webhook.execute).toHaveBeenCalled();
    });
  });
});
