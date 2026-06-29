import {
  INestApplication,
  ValidationPipe,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { AdminRoleGuard } from '../src/instructor/presentation/guards/admin-role.guard';
import { INSTRUCTOR_APPLICATION_REPOSITORY } from '../src/instructor/domain/repositories/instructor-application.repository';
import { ApproveInstructorApplicationUseCase } from '../src/instructor/application/use-cases/approve-instructor-application.use-case';
import { RejectInstructorApplicationUseCase } from '../src/instructor/application/use-cases/reject-instructor-application.use-case';
import { AdminInstructorController } from '../src/instructor/presentation/controllers/admin-instructor.controller';

describe('Admin (e2e) — backend-only endpoints', () => {
  let app: INestApplication;

  const mockRepo = {
    findByStatus: jest.fn(),
  };
  const approveUseCase = { execute: jest.fn() };
  const rejectUseCase = { execute: jest.fn() };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [AdminInstructorController],
      providers: [
        { provide: INSTRUCTOR_APPLICATION_REPOSITORY, useValue: mockRepo },
        { provide: ApproveInstructorApplicationUseCase, useValue: approveUseCase },
        { provide: RejectInstructorApplicationUseCase, useValue: rejectUseCase },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          if (!req.headers.authorization) throw new UnauthorizedException();
          req.user = { sub: 'admin-1' };
          return true;
        },
      })
      .overrideGuard(AdminRoleGuard)
      .useValue({
        canActivate: () => Promise.resolve(true),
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
    mockRepo.findByStatus.mockResolvedValue([
      { id: 'app-1', userId: 'u-1', status: 'PENDING', createdAt: new Date() },
    ]);
    approveUseCase.execute.mockResolvedValue(undefined);
    rejectUseCase.execute.mockResolvedValue(undefined);
  });

  describe('GET /admin/instructor-applications', () => {
    it('200 — lists applications', async () => {
      const { body } = await request(app.getHttpServer())
        .get('/admin/instructor-applications')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.applications).toHaveLength(1);
      expect(mockRepo.findByStatus).toHaveBeenCalledWith('PENDING', undefined, 20);
    });

    it('200 — respects query params', async () => {
      await request(app.getHttpServer())
        .get('/admin/instructor-applications?status=APPROVED&limit=10')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(mockRepo.findByStatus).toHaveBeenCalledWith('APPROVED', undefined, 10);
    });

    it('401 — rejects without Authorization', () =>
      request(app.getHttpServer())
        .get('/admin/instructor-applications')
        .expect(401));
  });

  describe('POST /admin/instructor-applications/:id/approve', () => {
    it('200 — approves application', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/admin/instructor-applications/app-1/approve')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.status).toBe('approved');
      expect(approveUseCase.execute).toHaveBeenCalledWith({
        applicationId: 'app-1',
        reviewedBy: 'admin-1',
      });
    });
  });

  describe('POST /admin/instructor-applications/:id/reject', () => {
    it('200 — rejects with reason', async () => {
      const { body } = await request(app.getHttpServer())
        .post('/admin/instructor-applications/app-1/reject')
        .set('Authorization', 'Bearer token')
        .send({ reason: 'incomplete documentation' })
        .expect(200);

      expect(body.status).toBe('rejected');
      expect(rejectUseCase.execute).toHaveBeenCalledWith({
        applicationId: 'app-1',
        reviewedBy: 'admin-1',
        rejectionReason: 'incomplete documentation',
      });
    });
  });
});
