import {
  INestApplication,
  ValidationPipe,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { EnrollmentApiController } from '../src/enrollment/presentation/enrollment-api.controller';
import { EnrollUserInCourseUseCase } from '../src/enrollment/application/use-cases/enroll-user-in-course.use-case';
import { CancelEnrollmentUseCase } from '../src/enrollment/application/use-cases/cancel-enrollment.use-case';
import { RefundEnrollmentUseCase } from '../src/enrollment/application/use-cases/refund-enrollment.use-case';
import { ConfirmEnrollmentPaymentUseCase } from '../src/enrollment/application/use-cases/confirm-enrollment-payment.use-case';
import { GetMyEnrollmentUseCase } from '../src/enrollment/application/use-cases/get-my-enrollment.use-case';
import { ENROLLMENT_COMMAND_IDEMPOTENCY } from '../src/enrollment/application/ports/enrollment-command-idempotency.port';

describe('Enrollment Paid (e2e) — backend-only endpoints', () => {
  let app: INestApplication;

  const enrollUser = { execute: jest.fn() };
  const confirmPayment = { execute: jest.fn() };
  const cancelEnrollment = { execute: jest.fn() };
  const refundEnrollment = { execute: jest.fn() };
  const getMyEnrollment = { execute: jest.fn() };

  const mockEntity = {
    id: 'enr-1',
    userId: 'user-1',
    courseId: BigInt(101),
    status: 'PENDING',
    activatedAt: null,
    createdAt: new Date('2026-06-01'),
    updatedAt: new Date('2026-06-01'),
  };

  const mockActiveEntity = {
    ...mockEntity,
    status: 'ACTIVE',
    activatedAt: new Date('2026-06-01'),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [EnrollmentApiController],
      providers: [
        { provide: EnrollUserInCourseUseCase, useValue: enrollUser },
        { provide: ConfirmEnrollmentPaymentUseCase, useValue: confirmPayment },
        { provide: CancelEnrollmentUseCase, useValue: cancelEnrollment },
        { provide: RefundEnrollmentUseCase, useValue: refundEnrollment },
        { provide: GetMyEnrollmentUseCase, useValue: getMyEnrollment },
        {
          provide: ENROLLMENT_COMMAND_IDEMPOTENCY,
          useValue: {
            tryBegin: jest.fn().mockResolvedValue({ kind: 'new' }),
            complete: jest.fn().mockResolvedValue(undefined),
          },
        },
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
  });

  describe('POST /courses/:courseId/enroll', () => {
    it('201 — starts enrollment (paid checkout)', async () => {
      enrollUser.execute.mockResolvedValue(mockEntity);

      const { body } = await request(app.getHttpServer())
        .post('/courses/101/enroll')
        .set('Authorization', 'Bearer token')
        .set('Idempotency-Key', 'idem-1')
        .expect(201);

      expect(body.success).toBe(true);
      expect(body.data.status).toBe('PENDING');
      expect(enrollUser.execute).toHaveBeenCalledWith({
        userId: 'user-1',
        courseId: BigInt(101),
      });
    });

    it('400 — rejects non-numeric courseId', () =>
      request(app.getHttpServer())
        .post('/courses/abc/enroll')
        .set('Authorization', 'Bearer token')
        .set('Idempotency-Key', 'idem-2')
        .expect(400));

    it('400 — rejects missing Idempotency-Key', () =>
      request(app.getHttpServer())
        .post('/courses/101/enroll')
        .set('Authorization', 'Bearer token')
        .expect(400));
  });

  describe('POST /courses/:courseId/enroll/confirm-payment', () => {
    it('200 — confirms payment', async () => {
      confirmPayment.execute.mockResolvedValue(mockActiveEntity);

      const { body } = await request(app.getHttpServer())
        .post('/courses/101/enroll/confirm-payment')
        .set('Authorization', 'Bearer token')
        .set('Idempotency-Key', 'idem-conf-1')
        .send({ paidAt: new Date().toISOString() })
        .expect(200);

      expect(body.data.status).toBe('ACTIVE');
      expect(body.data.activatedAt).toBeTruthy();
    });

    it('200 — confirms payment without paidAt', async () => {
      confirmPayment.execute.mockResolvedValue(mockActiveEntity);

      await request(app.getHttpServer())
        .post('/courses/101/enroll/confirm-payment')
        .set('Authorization', 'Bearer token')
        .set('Idempotency-Key', 'idem-conf-2')
        .send({})
        .expect(200);
    });
  });

  describe('POST /courses/:courseId/enroll/cancel', () => {
    it('200 — cancels enrollment', async () => {
      cancelEnrollment.execute.mockResolvedValue({
        ...mockEntity,
        status: 'CANCELLED',
      });

      const { body } = await request(app.getHttpServer())
        .post('/courses/101/enroll/cancel')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.data.status).toBe('CANCELLED');
    });
  });

  describe('POST /courses/:courseId/enroll/refund', () => {
    it('200 — refunds enrollment', async () => {
      refundEnrollment.execute.mockResolvedValue({
        ...mockActiveEntity,
        status: 'REFUNDED',
      });

      const { body } = await request(app.getHttpServer())
        .post('/courses/101/enroll/refund')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.data.status).toBe('REFUNDED');
    });
  });

  describe('GET /courses/:courseId/enroll/me', () => {
    it('200 — returns my enrollment', async () => {
      getMyEnrollment.execute.mockResolvedValue(mockActiveEntity);

      const { body } = await request(app.getHttpServer())
        .get('/courses/101/enroll/me')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.data.status).toBe('ACTIVE');
      expect(body.data.courseId).toBe('101');
    });

    it('401 — rejects without Authorization', () =>
      request(app.getHttpServer())
        .get('/courses/101/enroll/me')
        .expect(401));
  });
});
