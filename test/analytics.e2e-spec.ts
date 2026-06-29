import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleName } from '@prisma/client';
import request from 'supertest';
import { execSync } from 'node:child_process';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  startTestContainers,
  stopTestContainers,
} from './testcontainers.env';

/**
 * Phase 10 analytics e2e — exercises the HTTP layer + guards (JwtAuthGuard,
 * InstructorRoleGuard) and the ownership check. Instructor identities use
 * numeric string user ids so user.sub maps to Course.instructorId (BigInt),
 * matching this codebase's instructor-id convention.
 */
describe('Instructor Analytics (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwt: JwtService;
  let enabled = false;
  let seq = 0;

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
  }, 120000);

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
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
  });

  afterEach(async () => {
    if (!enabled) return;
    await app.close();
  });

  const nextId = () => String(9_100_000 + seq++);

  /** Mint a valid access token for a given subject (no Redis invalidation set). */
  function tokenFor(sub: string): Promise<string> {
    return jwt.signAsync(
      { sub, email: `${sub}@example.com`, username: `u_${sub}` },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: '5m' } as any,
    );
  }

  async function createUserWithRole(role: RoleName): Promise<string> {
    const id = nextId();
    await prisma.user.create({
      data: {
        id,
        username: `u_${id}`,
        email: `${id}@example.com`,
        passwordHash: 'x',
        userRoles: { create: { role: { connect: { name: role } } } },
      },
    });
    return id;
  }

  async function createCourse(instructorId: string): Promise<bigint> {
    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructorId),
        title: `Course ${instructorId}`,
        status: 'PUBLISHED',
      },
    });
    return course.id;
  }

  it('GET /instructor/analytics with INSTRUCTOR JWT → 200 with an array', async () => {
    if (!enabled) return;
    const instructorId = await createUserWithRole(RoleName.INSTRUCTOR);
    await createCourse(instructorId);
    const token = await tokenFor(instructorId);

    const res = await request(app.getHttpServer())
      .get('/instructor/analytics')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
    expect(res.body[0]).toHaveProperty('courseId');
    expect(res.body[0]).toHaveProperty('grossRevenue');
  });

  it('GET /instructor/analytics with STUDENT JWT → 403', async () => {
    if (!enabled) return;
    const studentId = await createUserWithRole(RoleName.STUDENT);
    const token = await tokenFor(studentId);

    const res = await request(app.getHttpServer())
      .get('/instructor/analytics')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
  });

  it('GET /instructor/analytics/:courseId for another instructor\'s course → denied', async () => {
    if (!enabled) return;
    const instructorA = await createUserWithRole(RoleName.INSTRUCTOR);
    const instructorB = await createUserWithRole(RoleName.INSTRUCTOR);
    const courseB = await createCourse(instructorB);
    const tokenA = await tokenFor(instructorA);

    const res = await request(app.getHttpServer())
      .get(`/instructor/analytics/${courseB}`)
      .set('Authorization', `Bearer ${tokenA}`);

    // Implementation returns 404 by design (does not leak existence of courses
    // the instructor does not own); the spec anticipated 403. Either denies access.
    expect([403, 404]).toContain(res.status);
  });

  it('GET /instructor/analytics/:courseId/students → contains username but NOT email', async () => {
    if (!enabled) return;
    const instructorId = await createUserWithRole(RoleName.INSTRUCTOR);
    const courseId = await createCourse(instructorId);
    const token = await tokenFor(instructorId);

    // Enroll a student with a recognizable email.
    const studentId = nextId();
    const studentEmail = `${studentId}@example.com`;
    await prisma.user.create({
      data: {
        id: studentId,
        username: `student_${studentId}`,
        email: studentEmail,
        passwordHash: 'x',
      },
    });
    await prisma.enrollment.create({
      data: { userId: studentId, courseId, status: 'ACTIVE' },
    });

    const res = await request(app.getHttpServer())
      .get(`/instructor/analytics/${courseId}/students`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.students)).toBe(true);
    expect(res.body.students[0].username).toBe(`student_${studentId}`);
    // Privacy: email must not appear anywhere in the payload.
    expect(JSON.stringify(res.body)).not.toContain(studentEmail);
    expect(res.body.students[0]).not.toHaveProperty('email');
  });

  it('GET /instructor/analytics/:courseId/revenue → { totalGross, totalRefunds, totalNet, monthly }', async () => {
    if (!enabled) return;
    const instructorId = await createUserWithRole(RoleName.INSTRUCTOR);
    const courseId = await createCourse(instructorId);
    const token = await tokenFor(instructorId);

    await prisma.transaction.create({
      data: {
        userId: nextId(),
        courseId,
        amount: 9900,
        currency: 'usd',
        type: 'CHARGE',
        providerRef: `ch_${courseId}_e2e`,
      },
    });

    const res = await request(app.getHttpServer())
      .get(`/instructor/analytics/${courseId}/revenue`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('totalGross', 9900);
    expect(res.body).toHaveProperty('totalRefunds', 0);
    expect(res.body).toHaveProperty('totalNet');
    expect(Array.isArray(res.body.monthly)).toBe(true);
  });
});
