import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { startTestContainers, stopTestContainers } from './testcontainers.env';
import { execSync } from 'node:child_process';

jest.setTimeout(120_000);

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;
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
    await app.init();
  });

  it('auth flow: signup -> login -> refresh -> logout -> protected 401', async () => {
    if (!enabled) return;
    const server = app.getHttpServer();

    const signupRes = await request(server).post('/auth/signup').send({
      username: 'user1',
      email: 'user1@example.com',
      password: 'password123',
    });
    expect(signupRes.status).toBe(201);
    expect(signupRes.body.accessToken).toBeTruthy();
    expect(signupRes.body.refreshToken).toBeTruthy();

    const loginRes = await request(server).post('/auth/login').send({
      email: 'user1@example.com',
      password: 'password123',
    });
    expect(loginRes.status).toBe(201);
    const accessToken = loginRes.body.accessToken as string;
    const refreshToken = loginRes.body.refreshToken as string;

    const meRes1 = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes1.status).toBe(200);

    const refreshRes = await request(server)
      .post('/auth/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(201);
    expect(refreshRes.body.accessToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).toBeTruthy();

    const logoutRes = await request(server)
      .post('/auth/logout')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ refreshToken });
    expect(logoutRes.status).toBe(201);

    const meRes2 = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes2.status).toBe(401);
  });
});
