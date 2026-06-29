import { IndexCourseUseCase } from './index-course.use-case';
import { CourseIndexSourcePort } from '../ports/course-index-source.port';
import { CourseSearchIndexRepository } from '../../domain/repositories/course-search-index.repository';

describe(IndexCourseUseCase.name, () => {
  const source = {
    findPublishedCourseForIndex: jest.fn(),
  } satisfies Partial<CourseIndexSourcePort>;

  const searchIndex = {
    runInTransaction: jest.fn(async (work: (tx: unknown) => Promise<unknown>) =>
      work({ tx: true }),
    ),
    tryBeginProjectionEvent: jest.fn().mockResolvedValue(true),
    findInstructorName: jest.fn(),
    findCategoryName: jest.fn(),
    upsertCourse: jest.fn(),
  } satisfies Partial<CourseSearchIndexRepository>;

  let useCase: IndexCourseUseCase;

  beforeEach(() => {
    jest.clearAllMocks();
    useCase = new IndexCourseUseCase(
      source as CourseIndexSourcePort,
      searchIndex as CourseSearchIndexRepository,
    );
  });

  it('populates correct CourseSearchIndex fields for a published course', async () => {
    source.findPublishedCourseForIndex.mockResolvedValue(baseCourse());
    searchIndex.findInstructorName.mockResolvedValue('Grace Hopper');
    searchIndex.findCategoryName.mockResolvedValue('Backend');

    await useCase.execute(101n);

    expect(searchIndex.upsertCourse).toHaveBeenCalledWith({
      ...baseCourse(),
      instructorName: 'Grace Hopper',
      categoryName: 'Backend',
      isActive: true,
    }, { tx: true });
  });

  it('keeps categoryName null when category is null', async () => {
    source.findPublishedCourseForIndex.mockResolvedValue({
      ...baseCourse(),
      categoryId: null,
    });
    searchIndex.findInstructorName.mockResolvedValue('Grace Hopper');
    searchIndex.findCategoryName.mockResolvedValue(null);

    await useCase.execute(101n);

    expect(searchIndex.findCategoryName).toHaveBeenCalledWith(null);
    expect(searchIndex.upsertCourse).toHaveBeenCalledWith(
      expect.objectContaining({
        categoryId: null,
        categoryName: null,
      }),
      { tx: true },
    );
  });

  it('fetches instructor name via the search read port', async () => {
    source.findPublishedCourseForIndex.mockResolvedValue(baseCourse());
    searchIndex.findInstructorName.mockResolvedValue('Read Port Instructor');
    searchIndex.findCategoryName.mockResolvedValue('Backend');

    await useCase.execute(101n);

    expect(searchIndex.findInstructorName).toHaveBeenCalledWith(501n);
    expect(searchIndex.upsertCourse).toHaveBeenCalledWith(
      expect.objectContaining({ instructorName: 'Read Port Instructor' }),
      { tx: true },
    );
  });

  it('is idempotent on re-index by using upsert', async () => {
    source.findPublishedCourseForIndex.mockResolvedValue(baseCourse());
    searchIndex.findInstructorName.mockResolvedValue('Grace Hopper');
    searchIndex.findCategoryName.mockResolvedValue('Backend');

    await useCase.execute(101n);
    await useCase.execute(101n);

    expect(searchIndex.upsertCourse).toHaveBeenCalledTimes(2);
  });

  it('uses projection ledger inside the indexing use case when event metadata is provided', async () => {
    source.findPublishedCourseForIndex.mockResolvedValue(baseCourse());
    searchIndex.findInstructorName.mockResolvedValue('Grace Hopper');
    searchIndex.findCategoryName.mockResolvedValue('Backend');

    await useCase.execute(101n, {
      eventId: 'event-1',
      handlerName: 'CourseSearchIndexHandler.onCoursePublished',
    });

    expect(searchIndex.tryBeginProjectionEvent).toHaveBeenCalledWith(
      { tx: true },
      'event-1',
      'CourseSearchIndexHandler.onCoursePublished',
    );
    expect(searchIndex.upsertCourse).toHaveBeenCalledTimes(1);
  });

  function baseCourse() {
    return {
      courseId: 101n,
      title: 'NestJS Advanced',
      description: 'Build production APIs',
      instructorId: 501n,
      categoryId: 301n,
      language: 'en',
      level: 'ADVANCED',
      priceInCents: 1999,
      enrollmentCount: 7,
      ratingAvg: 4.7,
      thumbnailUrl: 'https://cdn.example.com/nestjs.png',
      status: 'PUBLISHED',
      isDeleted: false,
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
  }
});
