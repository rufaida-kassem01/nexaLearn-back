import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { RoleName } from '@prisma/client';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { EventsModule } from '../events/events.module';
import { OutboxProcessorService } from '../events/outbox-processor.service';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { CoursesModule } from '../courses/courses.module';
import { PaymentsModule } from './payments.module';
import { CreatePaymentIntentUseCase } from './application/use-cases/create-payment-intent.use-case';
import { HandleStripeWebhookUseCase } from './application/use-cases/handle-stripe-webhook.use-case';
import { PaymentReconciliationService } from './application/services/payment-reconciliation.service';
import { PaymentExpirationService } from './application/services/payment-expiration.service';
import { STRIPE_CLIENT, StripeClientPort } from './application/ports/stripe.client';
import { startTestContainers, stopTestContainers } from '../../test/testcontainers.env';

describe('Payments flow (integration)', () => {
  let prisma: PrismaService;
  let outbox: OutboxProcessorService;
  let createIntent: CreatePaymentIntentUseCase;
  let webhook: HandleStripeWebhookUseCase;
  let reconciliation: PaymentReconciliationService;
  let expiration: PaymentExpirationService;
  let stripe: ReturnType<typeof fakeStripe>;
  let enabled = false;

  beforeAll(async () => {
    process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? 'sk_test_x';
    process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? 'whsec_x';

    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
    execSync('npx prisma db seed', { stdio: 'inherit' });

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, EventsModule, CoursesModule, EnrollmentModule, PaymentsModule],
    })
      .overrideProvider(STRIPE_CLIENT)
      .useValue((stripe = fakeStripe()))
      .compile();

    prisma = moduleRef.get(PrismaService);
    outbox = moduleRef.get(OutboxProcessorService);
    createIntent = moduleRef.get(CreatePaymentIntentUseCase);
    webhook = moduleRef.get(HandleStripeWebhookUseCase);
    reconciliation = moduleRef.get(PaymentReconciliationService);
    expiration = moduleRef.get(PaymentExpirationService);
  });

  afterAll(async () => {
    if (enabled) await prisma.$disconnect();
    await stopTestContainers();
  });

  async function drainOutbox(times: number = 5) {
    for (let i = 0; i < times; i++) {
      await (outbox as any).tick();
    }
  }

  async function setupPaidCourse(seed: string) {
    const instructor = await prisma.user.create({
      data: {
        id: `pay_inst_${seed}`,
        username: `pay_inst_${seed}`,
        email: `pay_inst_${seed}@example.com`,
        passwordHash: 'x',
        userRoles: { create: { role: { connect: { name: RoleName.INSTRUCTOR } } } },
      },
    });
    const student = await prisma.user.create({
      data: {
        id: `pay_stu_${seed}`,
        username: `pay_stu_${seed}`,
        email: `pay_stu_${seed}@example.com`,
        passwordHash: 'x',
        userRoles: { create: { role: { connect: { name: RoleName.STUDENT } } } },
      },
    });
    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructor.id),
        title: `Paid Course ${seed}`,
        status: 'PUBLISHED',
        modules: { create: { title: 'M1', orderIndex: 1, isPublished: true, lessons: { create: { title: 'L1', orderIndex: 1, isPreview: false, isPublished: true, contentType: 'VIDEO', contentUrl: 'https://example.com/1.mp4', durationSecs: 100 } } } },
      },
    });
    await prisma.coursePrice.upsert({
      where: { courseId: course.id },
      create: { courseId: course.id, amount: 1000, currency: 'usd', isFree: false },
      update: { amount: 1000, currency: 'usd', isFree: false },
    });
    return { instructor, student, course };
  }

  async function cleanupPaidCourse(input: {
    instructor: { id: string };
    student: { id: string };
    course: { id: bigint };
  }) {
    await prisma.course.delete({ where: { id: input.course.id } });
    await prisma.user.deleteMany({ where: { id: { in: [input.instructor.id, input.student.id] } } });
  }

  it('payment success via webhook activates enrollment and writes ledger', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('success');

    const intent = await createIntent.execute({ userId: student.id, courseId: course.id });
    expect(intent.clientSecret).toContain('secret_');

    const local = await prisma.paymentIntent.findFirst({ where: { userId: student.id, courseId: course.id } });
    expect(local?.status).toBe('PENDING');

    // Simulate stripe webhook success
    stripe.setNextWebhookEventForIntent(local!.id, 'payment_intent.succeeded', 'evt_1');
    await webhook.execute({ rawBody: Buffer.from('x'), signature: 'sig' });
    await drainOutbox(8);

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: student.id, courseId: course.id } },
    });
    expect(enrollment?.status).toBe('ACTIVE');

    const ledger = await prisma.projectionEventLedger.findMany({
      where: { handlerName: 'StripeWebhook' },
    });
    expect(ledger.length).toBe(1);

    await cleanupPaidCourse({ instructor, student, course });
  });

  it('reconciliation fixes missed webhook and emits outbox event', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('reconcile');
    const intent = await createIntent.execute({ userId: student.id, courseId: course.id });
    stripe.setIntentStatusByProviderRef(intent.paymentIntentId, 'succeeded');
    await reconciliation.tick();
    await drainOutbox(8);
    const saved = await prisma.paymentIntent.findUnique({ where: { id: intent.paymentIntentId } });
    expect(saved?.status).toBe('SUCCEEDED');
    await cleanupPaidCourse({ instructor, student, course });
  });

  it('expired payment becomes FAILED', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('expire');
    const intent = await createIntent.execute({ userId: student.id, courseId: course.id });
    await prisma.paymentIntent.update({
      where: { id: intent.paymentIntentId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await expiration.tick();
    const saved = await prisma.paymentIntent.findUnique({ where: { id: intent.paymentIntentId } });
    expect(saved?.status).toBe('FAILED');
    expect(saved?.failedAt).toBeTruthy();
    await cleanupPaidCourse({ instructor, student, course });
  });

  it('duplicate intent is prevented', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('dedupe-intent');
    const first = await createIntent.execute({ userId: student.id, courseId: course.id });
    const second = await createIntent.execute({ userId: student.id, courseId: course.id });
    expect(second.paymentIntentId).toBe(first.paymentIntentId);
    const count = await prisma.paymentIntent.count({ where: { userId: student.id, courseId: course.id } });
    expect(count).toBe(1);
    await cleanupPaidCourse({ instructor, student, course });
  });

  it('duplicate webhook is safe (single charge ledger)', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('dedupe-webhook');
    const intent = await createIntent.execute({ userId: student.id, courseId: course.id });
    stripe.setNextWebhookEventForIntent(intent.paymentIntentId, 'payment_intent.succeeded', 'evt_dup');
    await webhook.execute({ rawBody: Buffer.from('x'), signature: 'sig' });
    stripe.setNextWebhookEventForIntent(intent.paymentIntentId, 'payment_intent.succeeded', 'evt_dup');
    await webhook.execute({ rawBody: Buffer.from('x'), signature: 'sig' });
    const ledgerCount = await prisma.transaction.count({
      where: { providerRef: stripe.getProviderRefByIntent(intent.paymentIntentId), type: 'CHARGE' },
    });
    expect(ledgerCount).toBe(1);
    await cleanupPaidCourse({ instructor, student, course });
  });

  it('enrollment uniqueness is enforced in DB', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('enroll-unique');
    await prisma.enrollment.create({ data: { userId: student.id, courseId: course.id, status: 'PENDING' } });
    await expect(
      prisma.enrollment.create({ data: { userId: student.id, courseId: course.id, status: 'PENDING' } }),
    ).rejects.toBeTruthy();
    await cleanupPaidCourse({ instructor, student, course });
  });

  it('metadata mismatch is rejected', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('metadata');
    const intent = await createIntent.execute({ userId: student.id, courseId: course.id });
    stripe.setNextWebhookEventForIntent(intent.paymentIntentId, 'payment_intent.succeeded', 'evt_bad_meta', {
      userId: 'attacker',
    });
    await expect(webhook.execute({ rawBody: Buffer.from('x'), signature: 'sig' })).rejects.toBeTruthy();
    const saved = await prisma.paymentIntent.findUnique({ where: { id: intent.paymentIntentId } });
    expect(saved?.status).toBe('PENDING');
    await cleanupPaidCourse({ instructor, student, course });
  });

  it('refund webhook revokes access', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('refund');
    const intent = await createIntent.execute({ userId: student.id, courseId: course.id });
    stripe.setNextWebhookEventForIntent(intent.paymentIntentId, 'payment_intent.succeeded', 'evt_paid');
    await webhook.execute({ rawBody: Buffer.from('x'), signature: 'sig' });
    await drainOutbox(8);
    stripe.setNextWebhookEventForIntent(intent.paymentIntentId, 'charge.refunded', 'evt_refund');
    await webhook.execute({ rawBody: Buffer.from('x'), signature: 'sig' });
    await drainOutbox(8);
    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: student.id, courseId: course.id } },
    });
    expect(enrollment?.status).toBe('CANCELLED');
    const saved = await prisma.paymentIntent.findUnique({ where: { id: intent.paymentIntentId } });
    expect(saved?.status).toBe('REFUNDED');
    expect(saved?.refundedAt).toBeTruthy();
    await cleanupPaidCourse({ instructor, student, course });
  });

  it('webhook rollback keeps payment unchanged on tx error', async () => {
    if (!enabled) return;
    const { instructor, student, course } = await setupPaidCourse('rollback');
    const intent = await createIntent.execute({ userId: student.id, courseId: course.id });
    const spy = jest
      .spyOn(prisma.transaction, 'create')
      .mockRejectedValueOnce(new Error('forced-ledger-failure'));
    stripe.setNextWebhookEventForIntent(intent.paymentIntentId, 'payment_intent.succeeded', 'evt_rollback');
    await expect(webhook.execute({ rawBody: Buffer.from('x'), signature: 'sig' })).rejects.toThrow(
      'forced-ledger-failure',
    );
    spy.mockRestore();
    const saved = await prisma.paymentIntent.findUnique({ where: { id: intent.paymentIntentId } });
    expect(saved?.status).toBe('PENDING');
    await cleanupPaidCourse({ instructor, student, course });
  });
});

function fakeStripe(): StripeClientPort & {
  setNextWebhookEventForIntent: (
    paymentIntentId: string,
    type: string,
    eventId: string,
    overrides?: Partial<{ userId: string; courseId: string; paymentIntentId: string }>,
  ) => void;
  setIntentStatusByProviderRef: (paymentIntentId: string, status: string) => void;
  getProviderRefByIntent: (paymentIntentId: string) => string;
} {
  let seq = 0;
  const intentToProviderRef = new Map<string, string>();
  const providerRefStore = new Map<
    string,
    { status: string; metadata: Record<string, string | undefined>; clientSecret: string }
  >();
  let nextEvent: any = null;

  const buildEventForIntent = (
    paymentIntentId: string,
    type: string,
    eventId: string,
    overrides?: Partial<{ userId: string; courseId: string; paymentIntentId: string }>,
  ) => {
    const providerRef = intentToProviderRef.get(paymentIntentId);
    if (!providerRef) throw new Error('Missing providerRef for intent');
    const store = providerRefStore.get(providerRef);
    const metadata = {
      ...store?.metadata,
      ...(overrides ?? {}),
    };
    if (type === 'charge.refunded') {
      return {
        id: eventId,
        type,
        data: { object: { payment_intent: providerRef, metadata } },
      };
    }
    return {
      id: eventId,
      type,
      data: { object: { id: providerRef, metadata } },
    };
  };

  return {
    async createPaymentIntent(input) {
      seq += 1;
      const providerRef = `stripe_pi_${seq}`;
      const clientSecret = `secret_${seq}`;
      intentToProviderRef.set(input.metadata.paymentIntentId, providerRef);
      providerRefStore.set(providerRef, {
        status: 'requires_payment_method',
        metadata: input.metadata,
        clientSecret,
      });
      return { id: providerRef, clientSecret };
    },
    async createRefund() {
      return { id: 're_1' };
    },
    async retrievePaymentIntent(input) {
      const row = providerRefStore.get(input.paymentIntentId);
      if (!row) {
        return { id: input.paymentIntentId, status: 'requires_payment_method', clientSecret: null, metadata: {} };
      }
      return {
        id: input.paymentIntentId,
        status: row.status,
        clientSecret: row.clientSecret,
        metadata: row.metadata,
      };
    },
    constructWebhookEvent() {
      if (nextEvent) {
        const out = nextEvent;
        nextEvent = null;
        return out;
      }
      return {
        id: 'evt_default',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'missing', metadata: {} } },
      };
    },
    setNextWebhookEventForIntent(paymentIntentId, type, eventId, overrides) {
      nextEvent = buildEventForIntent(paymentIntentId, type, eventId, overrides);
    },
    setIntentStatusByProviderRef(paymentIntentId, status) {
      const providerRef = intentToProviderRef.get(paymentIntentId);
      if (!providerRef) return;
      const row = providerRefStore.get(providerRef);
      if (!row) return;
      row.status = status;
      providerRefStore.set(providerRef, row);
    },
    getProviderRefByIntent(paymentIntentId) {
      const providerRef = intentToProviderRef.get(paymentIntentId);
      if (!providerRef) throw new Error('Missing providerRef');
      return providerRef;
    },
  } as any;
}

