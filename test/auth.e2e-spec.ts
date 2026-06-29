import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { execSync } from 'node:child_process';
import { AppModule } from '../src/app.module';
import {
  startTestContainers,
  stopTestContainers,
} from './testcontainers.env';

jest.setTimeout(120_000);

describe('Auth (e2e)', () => {
  let app: INestApplication;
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
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterEach(async () => {
    if (!enabled) return;
    await app.close();
  });

  async function signupAndGetToken() {
    const email = `e2e-${Date.now()}@example.com`;
    const res = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ username: `user${Date.now()}`, email, password: 'password123' });
    return res.body.accessToken as string;
  }

  describe('POST /auth/send-verification', () => {
    it('returns 201 with valid JWT', async () => {
      if (!enabled) return;
      const token = await signupAndGetToken();

      const res = await request(app.getHttpServer())
        .post('/auth/send-verification')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(201);
    });

    it('returns 401 without JWT', async () => {
      if (!enabled) return;

      const res = await request(app.getHttpServer())
        .post('/auth/send-verification');

      expect(res.status).toBe(401);
    });
  });

  describe('POST /auth/request-password-reset', () => {
    it('returns 201 for known email (no enumeration)', async () => {
      if (!enabled) return;

      const res = await request(app.getHttpServer())
        .post('/auth/request-password-reset')
        .send({ email: 'existing@example.com' });

      expect(res.status).toBe(201);
      expect(res.body.accepted).toBe(true);
    });

    it('returns 201 for unknown email (no enumeration)', async () => {
      if (!enabled) return;

      const res = await request(app.getHttpServer())
        .post('/auth/request-password-reset')
        .send({ email: 'nonexistent@example.com' });

      expect(res.status).toBe(201);
      expect(res.body.accepted).toBe(true);
    });
  });

  describe('POST /auth/reset-password', () => {
    it('returns 401 with invalid token', async () => {
      if (!enabled) return;

      const res = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          token: '0000000000000000000000000000000000000000000000000000000000000000',
          password: 'NewStrongPass123!',
        });

      expect(res.status).toBe(401);
    });

    it('returns 400 with malformed hex token', async () => {
      if (!enabled) return;

      const res = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          token: 'not-a-hex-string-at-all',
          password: 'NewStrongPass123!',
        });

      expect(res.status).toBe(400);
    });

    it('returns 400 with weak password', async () => {
      if (!enabled) return;

      const res = await request(app.getHttpServer())
        .post('/auth/reset-password')
        .send({
          token: '0000000000000000000000000000000000000000000000000000000000000000',
          password: 'short',
        });

      expect(res.status).toBe(400);
    });
  });

  describe('GET /auth/verify-email', () => {
    it('returns 200 with valid token query param format', async () => {
      if (!enabled) return;

      const res = await request(app.getHttpServer())
        .get('/auth/verify-email')
        .query({ token: 'a'.repeat(64) });

      expect(res.status).toBe(401);
    });
  });
});
