import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { RoleName } from '@prisma/client';
import { execSync } from 'node:child_process';
import { ThrottlerGuard } from '@nestjs/throttler';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { SendEmailVerificationUseCase } from '../src/auth/application/use-cases/send-email-verification.use-case';
import {
  startTestContainers,
  stopTestContainers,
} from './testcontainers.env';

jest.setTimeout(120_000);

describe('Instructor (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma db push --skip-generate', {
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL, DOTENV_CONFIG_PATH: '' },
    });
    execSync('npx ts-node prisma/seed.ts', {
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL, DOTENV_CONFIG_PATH: '' },
    });
  }, 120_000);

  afterAll(async () => {
    await stopTestContainers();
  });

  beforeEach(async () => {
    if (!enabled) return;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(SendEmailVerificationUseCase)
      .useValue({ execute: () => Promise.resolve({ sent: false }) })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    if (!enabled) return;
    await app.close();
  });

  async function signupAndGetToken(email: string) {
    const res = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ username: `user${Date.now()}${Math.random().toString(36).slice(2, 6)}`, email, password: 'password123' });
    return { token: res.body.accessToken as string, userId: res.body.user.id };
  }

  async function makeAdmin(userId: string) {
    const adminRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.ADMIN },
    });
    await prisma.userRole.create({
      data: { userId, roleId: adminRole.id },
    });
  }

  describe('POST /instructor/apply', () => {
    it('returns 201 with valid JWT', async () => {
      if (!enabled) return;
      const { token } = await signupAndGetToken(`e2e-apply-${Date.now()}@example.com`);

      const res = await request(app.getHttpServer())
        .post('/instructor/apply')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(201);
      expect(res.body.applicationId).toBeDefined();
    });

    it('returns 401 without JWT', async () => {
      if (!enabled) return;

      const res = await request(app.getHttpServer())
        .post('/instructor/apply');

      expect(res.status).toBe(401);
    });

    it('returns 409 when reapplying with pending application', async () => {
      if (!enabled) return;
      const email = `e2e-dup-${Date.now()}@example.com`;
      const { token } = await signupAndGetToken(email);

      await request(app.getHttpServer())
        .post('/instructor/apply')
        .set('Authorization', `Bearer ${token}`);

      const res = await request(app.getHttpServer())
        .post('/instructor/apply')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(409);
    });
  });

  describe('POST /admin/instructor-applications/:id/approve', () => {
    it('returns 200 when admin approves', async () => {
      if (!enabled) return;
      const email1 = `e2e-approve-${Date.now()}@example.com`;
      const email2 = `e2e-approve-admin-${Date.now()}@example.com`;
      const { token: userToken, userId } = await signupAndGetToken(email1);
      const { token: adminToken, userId: adminId } = await signupAndGetToken(email2);
      await makeAdmin(adminId);

      const applyRes = await request(app.getHttpServer())
        .post('/instructor/apply')
        .set('Authorization', `Bearer ${userToken}`);
      const appId = applyRes.body.applicationId;

      const res = await request(app.getHttpServer())
        .post(`/admin/instructor-applications/${appId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('approved');
    });

    it('returns 403 when non-admin tries to approve', async () => {
      if (!enabled) return;
      const email1 = `e2e-noadmin-${Date.now()}@example.com`;
      const { token: userToken } = await signupAndGetToken(email1);

      const applyRes = await request(app.getHttpServer())
        .post('/instructor/apply')
        .set('Authorization', `Bearer ${userToken}`);
      const appId = applyRes.body.applicationId;

      const res = await request(app.getHttpServer())
        .post(`/admin/instructor-applications/${appId}/approve`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(403);
    });
  });

  describe('Course ownership guard', () => {
    it('allows instructor to create a course', async () => {
      if (!enabled) return;
      const email = `e2e-course-owner-${Date.now()}@example.com`;
      const { token } = await signupAndGetToken(email);
      const { token: adminToken, userId: adminId } = await signupAndGetToken(
        `e2e-course-admin-${Date.now()}@example.com`,
      );
      await makeAdmin(adminId);

      const applyRes = await request(app.getHttpServer())
        .post('/instructor/apply')
        .set('Authorization', `Bearer ${token}`);
      const appId = applyRes.body.applicationId;

      await request(app.getHttpServer())
        .post(`/admin/instructor-applications/${appId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);

      const res = await request(app.getHttpServer())
        .post('/courses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          instructorId: '1',
          title: 'My Course',
          description: 'A great course',
          basePrice: 0,
          language: 'en',
          level: 'BEGINNER',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
    });
  });
});
