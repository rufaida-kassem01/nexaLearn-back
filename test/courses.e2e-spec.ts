import { INestApplication, ValidationPipe, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../src/auth/presentation/guards/optional-jwt-auth.guard';
import { REDIS_AUTH_STORE } from '../src/auth/infrastructure/redis/tokens';
import {
  COURSE_EXTERNAL_REFERENCES_VALIDATOR,
} from '../src/courses/application/services/course-external-references.validator';
import { AddLessonUseCase } from '../src/courses/application/use-cases/add-lesson.use-case';
import { AddModuleUseCase } from '../src/courses/application/use-cases/add-module.use-case';
import { CreateCourseUseCase } from '../src/courses/application/use-cases/create-course.use-case';
import { GetCourseContentForUserUseCase } from '../src/courses/application/use-cases/get-course-content-for-user.use-case';
import { GetCourseUseCase } from '../src/courses/application/use-cases/get-course.use-case';
import { ListCoursesUseCase } from '../src/courses/application/use-cases/list-courses.use-case';
import { PublishCourseUseCase } from '../src/courses/application/use-cases/publish-course.use-case';
import { ReorderLessonsUseCase } from '../src/courses/application/use-cases/reorder-lessons.use-case';
import { ReorderModulesUseCase } from '../src/courses/application/use-cases/reorder-modules.use-case';
import { CourseOwnerGuard } from '../src/courses/presentation/guards/course-owner.guard';
import { PrismaUserAdminReader } from '../src/courses/infrastructure/access/prisma-user-admin.reader';
import {
  CourseEntity,
  CourseLevel,
  CourseStatus,
} from '../src/courses/domain/entities/course.entity';
import { COURSE_REPOSITORY } from '../src/courses/domain/repositories/tokens';
import { CoursesController } from '../src/courses/presentation/controllers/courses.controller';

// For a real integration test, use testcontainers to spin up Postgres.
// Here we mock the repository to keep this test fast and CI-portable.
describe('CoursesController (e2e)', () => {
  let app: INestApplication;
  let accessToken: string;

  const mockCourse = new CourseEntity({
    id: 1n,
    instructorId: 10n,
    categoryId: null,
    title: 'E2E Course',
    subtitle: null,
    description: null,
    language: 'en',
    level: CourseLevel.ALL_LEVELS,
    thumbnailUrl: null,
    previewVideoUrl: null,
    status: CourseStatus.DRAFT,
    isFree: false,
    basePrice: 29.99,
    ratingAvg: 0,
    totalEnrollments: 0,
    isDeleted: false,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  });

  const mockCourseRepository = {
    create: jest.fn().mockResolvedValue(mockCourse),
    findById: jest.fn(),
    findPageWithStructure: jest.fn(),
    save: jest.fn(),
    exists: jest.fn(),
  };

  const mockReferencesValidator = {
    instructorExists: jest.fn().mockResolvedValue(true),
    categoryExists: jest.fn().mockResolvedValue(true),
  };

  const mockAuthStore = {
    getAccessInvalidBeforeMs: jest.fn().mockResolvedValue(null),
  };

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET ?? 'test-access-secret';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [CoursesController],
      providers: [
        CreateCourseUseCase,
        ListCoursesUseCase,
        { provide: GetCourseUseCase, useValue: { execute: jest.fn() } },
        { provide: AddModuleUseCase, useValue: { execute: jest.fn() } },
        { provide: AddLessonUseCase, useValue: { execute: jest.fn() } },
        { provide: PublishCourseUseCase, useValue: { execute: jest.fn() } },
        { provide: ReorderModulesUseCase, useValue: { execute: jest.fn() } },
        { provide: ReorderLessonsUseCase, useValue: { execute: jest.fn() } },
        {
          provide: GetCourseContentForUserUseCase,
          useValue: { execute: jest.fn() },
        },
        { provide: COURSE_REPOSITORY, useValue: mockCourseRepository },
        {
          provide: COURSE_EXTERNAL_REFERENCES_VALIDATOR,
          useValue: mockReferencesValidator,
        },
        { provide: REDIS_AUTH_STORE, useValue: mockAuthStore },
        {
          provide: PrismaUserAdminReader,
          useValue: { userHasAdminRole: jest.fn().mockResolvedValue(false) },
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
      .overrideGuard(OptionalJwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          if (req.headers.authorization) {
            req.user = { sub: 'user-1' };
          }
          return true;
        },
      })
      .overrideGuard(CourseOwnerGuard)
      .useValue({
        canActivate: () => Promise.resolve(true),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    accessToken = 'mock-token';
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /courses', () => {
    it('201 — creates a course', async () => {
      // Arrange
      mockCourseRepository.create.mockResolvedValue(mockCourse);

      // Act
      const { body } = await request(app.getHttpServer())
        .post('/courses')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          instructorId: '10',
          title: 'E2E Course',
          isFree: false,
          basePrice: 29.99,
        })
        .expect(201);

      // Assert
      expect(body.title).toBe('E2E Course');
      expect(body.status).toBe('DRAFT');
    });

    it('401 — rejects requests without an Authorization header', async () => {
      // Arrange
      const payload = {
        instructorId: '10',
        title: 'Unauthorized Course',
        isFree: false,
        basePrice: 29.99,
      };

      // Act
      const response = await request(app.getHttpServer())
        .post('/courses')
        .send(payload);

      // Assert
      expect(response.status).toBe(401);
    });

    it('400 — rejects missing title', () =>
      request(app.getHttpServer())
        .post('/courses')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ instructorId: '10' })
        .expect(400));

    it('400 — rejects negative basePrice', () =>
      request(app.getHttpServer())
        .post('/courses')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ instructorId: '10', title: 'Bad Price', basePrice: -10 })
        .expect(400));

    it('400 — rejects invalid thumbnailUrl', () =>
      request(app.getHttpServer())
        .post('/courses')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          instructorId: '10',
          title: 'Bad URL',
          thumbnailUrl: 'not-a-url',
        })
        .expect(400));
  });

  describe('GET /courses', () => {
    it('200 — returns an empty paginated list shape', async () => {
      // Arrange
      mockCourseRepository.findPageWithStructure.mockResolvedValue([]);

      // Act
      const { body } = await request(app.getHttpServer())
        .get('/courses')
        .expect(200);

      // Assert
      expect(body).toEqual({
        items: [],
        nextCursor: null,
        hasMore: false,
      });
    });
  });
});
