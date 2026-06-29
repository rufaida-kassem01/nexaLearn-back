import {
  INestApplication,
  ValidationPipe,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { StreakController } from '../src/streak/presentation/streak.controller';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Streak (e2e) — backend-only endpoint', () => {
  let app: INestApplication;

  const mockPrisma = {
    userStreak: { findUnique: jest.fn() },
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [StreakController],
      providers: [{ provide: PrismaService, useValue: mockPrisma }],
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

  describe('GET /users/me/streak', () => {
    it('200 — returns streak when record exists', async () => {
      mockPrisma.userStreak.findUnique.mockResolvedValue({
        userId: 'user-1',
        currentStreak: 5,
        lastActiveAt: new Date('2026-06-28'),
      });

      const { body } = await request(app.getHttpServer())
        .get('/users/me/streak')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.currentStreak).toBe(5);
      expect(body.lastActiveAt).toBeTruthy();
      expect(mockPrisma.userStreak.findUnique).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });
    });

    it('200 — returns zero streak when no record exists', async () => {
      mockPrisma.userStreak.findUnique.mockResolvedValue(null);

      const { body } = await request(app.getHttpServer())
        .get('/users/me/streak')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.currentStreak).toBe(0);
      expect(body.lastActiveAt).toBeNull();
    });

    it('401 — rejects without Authorization', () =>
      request(app.getHttpServer())
        .get('/users/me/streak')
        .expect(401));
  });
});
