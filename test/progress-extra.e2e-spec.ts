import {
  INestApplication,
  ValidationPipe,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { ProgressController } from '../src/progress/presentation/progress.controller';
import { UpdateLessonProgressUseCase } from '../src/progress/application/use-cases/update-lesson-progress.use-case';
import { GetLessonProgressUseCase } from '../src/progress/application/use-cases/get-lesson-progress.use-case';
import { GetCourseProgressUseCase } from '../src/progress/application/use-cases/get-course-progress.use-case';
import { GetResumeUseCase } from '../src/progress/application/use-cases/get-resume.use-case';

describe('Progress Extra (e2e) — backend-only resume endpoint', () => {
  let app: INestApplication;

  const updateProgress = { execute: jest.fn() };
  const getLessonProgress = { execute: jest.fn() };
  const getCourseProgress = { execute: jest.fn() };
  const getResume = { execute: jest.fn() };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [ProgressController],
      providers: [
        { provide: UpdateLessonProgressUseCase, useValue: updateProgress },
        { provide: GetLessonProgressUseCase, useValue: getLessonProgress },
        { provide: GetCourseProgressUseCase, useValue: getCourseProgress },
        { provide: GetResumeUseCase, useValue: getResume },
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
    getResume.execute.mockResolvedValue({
      courseId: '101',
      lastLessonId: '42',
      lastModuleId: '5',
      progressPercent: 35,
    });
  });

  describe('GET /courses/:courseId/resume', () => {
    it('200 — returns resume info', async () => {
      const { body } = await request(app.getHttpServer())
        .get('/courses/101/resume')
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.courseId).toBe('101');
      expect(body.lastLessonId).toBe('42');
      expect(body.progressPercent).toBe(35);
      expect(getResume.execute).toHaveBeenCalledWith({
        courseId: BigInt(101),
        userId: 'user-1',
      });
    });

    it('400 — rejects non-numeric courseId', () =>
      request(app.getHttpServer())
        .get('/courses/abc/resume')
        .set('Authorization', 'Bearer token')
        .expect(400));

    it('401 — rejects without Authorization', () =>
      request(app.getHttpServer())
        .get('/courses/101/resume')
        .expect(401));
  });
});
