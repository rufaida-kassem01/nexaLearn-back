import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { SearchCategoryCoursesUseCase } from '../src/search/application/use-cases/search-category-courses.use-case';
import { SearchCoursesUseCase } from '../src/search/application/use-cases/search-courses.use-case';
import { GetCategoriesUseCase } from '../src/search/application/use-cases/get-categories.use-case';
import { CourseSearchIndexRepository } from '../src/search/domain/repositories/course-search-index.repository';
import { SearchController } from '../src/search/presentation/controllers/search.controller';

describe('SearchController (e2e)', () => {
  let app: INestApplication;

  const courses = [
    {
      courseId: '1',
      title: 'NestJS Advanced APIs',
      description: 'Build scalable NestJS systems',
      instructorId: '10',
      instructorName: 'Ada',
      categoryId: '100',
      categoryName: 'Backend',
      language: 'en',
      level: 'BEGINNER',
      isFree: true,
      priceInCents: 0,
      enrollmentCount: 5,
      ratingAvg: 4.8,
      thumbnailUrl: null,
      rankScore: 0.91,
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
    {
      courseId: '2',
      title: 'TypeScript Mastery',
      description: 'Deep language patterns',
      instructorId: '11',
      instructorName: 'Grace',
      categoryId: '100',
      categoryName: 'Backend',
      language: 'en',
      level: 'ADVANCED',
      isFree: false,
      priceInCents: 1999,
      enrollmentCount: 2,
      ratingAvg: 4.5,
      thumbnailUrl: null,
      rankScore: 0.7,
      publishedAt: new Date('2026-02-01T00:00:00.000Z'),
    },
  ];

  const repository = {
    search: jest.fn(async (query) => {
      let results = [...courses];
      if (query.query) {
        const q = query.query.toLowerCase();
        results = results.filter(
          (course) =>
            course.title.toLowerCase().includes(q) ||
            course.description?.toLowerCase().includes(q),
        );
      }
      if (query.price === 'free') {
        results = results.filter((course) => course.isFree);
      }
      if (query.level) {
        results = results.filter((course) => course.level === query.level);
      }
      return { results, nextCursor: null, total: results.length };
    }),
    searchByCategorySlug: jest.fn(),
    getCategoryTree: jest.fn(async () => [
      {
        id: 100n,
        parentId: null,
        name: 'Backend',
        slug: 'backend',
        description: null,
        iconUrl: null,
        isActive: true,
        orderIndex: 0,
        children: [
          {
            id: 101n,
            parentId: 100n,
            name: 'NestJS',
            slug: 'nestjs',
            description: null,
            iconUrl: null,
            isActive: true,
            orderIndex: 0,
            children: [],
          },
        ],
      },
    ]),
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [SearchController],
      providers: [
        SearchCoursesUseCase,
        SearchCategoryCoursesUseCase,
        GetCategoriesUseCase,
        { provide: CourseSearchIndexRepository, useValue: repository },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('GET /courses/search?q=nestjs returns matching results', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/courses/search')
      .query({ q: 'nestjs' })
      .expect(200);

    expect(body.results).toHaveLength(1);
    expect(body.results[0].title.toLowerCase()).toContain('nestjs');
    expect(repository.search).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'nestjs' }),
    );
  });

  it('GET /courses/search?isFree=true returns only free courses', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/courses/search')
      .query({ isFree: true })
      .expect(200);

    expect(body.results.every((course: { isFree: boolean }) => course.isFree)).toBe(
      true,
    );
    expect(repository.search).toHaveBeenCalledWith(
      expect.objectContaining({ price: 'free' }),
    );
  });

  it('GET /courses/search?level=BEGINNER returns only beginner courses', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/courses/search')
      .query({ level: 'BEGINNER' })
      .expect(200);

    expect(
      body.results.every((course: { level: string }) => course.level === 'BEGINNER'),
    ).toBe(true);
  });

  it('GET /categories returns a tree structure with children', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/categories')
      .expect(200);

    expect(body[0].name).toBe('Backend');
    expect(body[0].children).toHaveLength(1);
    expect(body[0].children[0].name).toBe('NestJS');
  });

  it('GET /courses/search with invalid sort returns 400', () =>
    request(app.getHttpServer())
      .get('/courses/search')
      .query({ sort: 'popularish' })
      .expect(400));
});
