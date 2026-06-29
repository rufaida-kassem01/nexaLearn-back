import { PrismaCourseRepository } from './prisma-course.repository';
import {
  CourseEntity,
  CourseLevel,
  CourseStatus,
} from '../../../domain/entities/course.entity';
import { CourseOptimisticLockException } from '../../../domain/exceptions/course.exceptions';

function baseCourse(): CourseEntity {
  return new CourseEntity({
    id: 1n,
    instructorId: 2n,
    categoryId: null,
    title: 'Course',
    subtitle: null,
    description: null,
    language: 'en',
    level: CourseLevel.BEGINNER,
    thumbnailUrl: null,
    previewVideoUrl: null,
    status: CourseStatus.DRAFT,
    isFree: false,
    basePrice: 0,
    ratingAvg: 0,
    totalEnrollments: 0,
    isDeleted: false,
    version: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    modules: [],
    loadedScopes: ['modules', 'lessons'],
  });
}

describe('PrismaCourseRepository', () => {
  const prisma = {
    outboxEvent: {
      createMany: jest.fn(),
    },
    $transaction: jest.fn(),
    course: {
      updateMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    module: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    lesson: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      deleteMany: jest.fn(),
      updateMany: jest.fn(),
    },
  } as any;
  const outboxPublisher = { publish: jest.fn(), publishMany: jest.fn() };
  const repo = new PrismaCourseRepository(prisma, outboxPublisher as any);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('throws optimistic lock conflict when version mismatches', async () => {
    prisma.course.updateMany.mockResolvedValue({ count: 0 });
    const course = baseCourse();
    await expect(repo.save(course)).rejects.toBeInstanceOf(
      CourseOptimisticLockException,
    );
  });

  it('loads only modules for module update path', async () => {
    prisma.course.findFirst.mockResolvedValue({
      id: 1n,
      instructorId: 2n,
      categoryId: null,
      title: 'Course',
      subtitle: null,
      description: null,
      language: 'en',
      level: 'BEGINNER',
      thumbnailUrl: null,
      previewVideoUrl: null,
      status: 'DRAFT',
      isFree: false,
      basePrice: 0,
      ratingAvg: 0,
      totalEnrollments: 0,
      isDeleted: false,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      modules: [],
    });

    await repo.findByIdForModuleUpdate(1n);

    expect(prisma.course.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1n, isDeleted: false },
        include: {
          modules: {
            where: { isDeleted: false },
            orderBy: { orderIndex: 'asc' },
          },
        },
      }),
    );
  });

  it('loads single module with lessons for lesson update path', async () => {
    prisma.course.findFirst.mockResolvedValue({
      id: 1n,
      instructorId: 2n,
      categoryId: null,
      title: 'Course',
      subtitle: null,
      description: null,
      language: 'en',
      level: 'BEGINNER',
      thumbnailUrl: null,
      previewVideoUrl: null,
      status: 'DRAFT',
      isFree: false,
      basePrice: 0,
      ratingAvg: 0,
      totalEnrollments: 0,
      isDeleted: false,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      modules: [{ id: 55n, isDeleted: false, lessons: [] }],
    });

    await repo.findByIdForLessonUpdate(1n, 55n);

    expect(prisma.course.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1n, isDeleted: false },
        include: {
          modules: {
            where: { id: 55n, isDeleted: false },
            include: {
              lessons: { where: { isDeleted: false }, orderBy: { orderIndex: 'asc' } },
            },
          },
        },
      }),
    );
  });

  it('applies diff persistence for removed modules', async () => {
    const course = baseCourse();
    prisma.course.updateMany.mockResolvedValue({ count: 1 });
    prisma.course.findUnique
      .mockResolvedValueOnce({
        id: 1n,
        instructorId: 2n,
        categoryId: null,
        title: 'Course',
        subtitle: null,
        description: null,
        language: 'en',
        level: 'BEGINNER',
        thumbnailUrl: null,
        previewVideoUrl: null,
        status: 'DRAFT',
        isFree: false,
        basePrice: 0,
        ratingAvg: 0,
        totalEnrollments: 0,
        isDeleted: false,
        version: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        modules: [{ id: 99n, isDeleted: false, lessons: [] }],
      })
      .mockResolvedValueOnce({
        id: 1n,
        instructorId: 2n,
        categoryId: null,
        title: 'Course',
        subtitle: null,
        description: null,
        language: 'en',
        level: 'BEGINNER',
        thumbnailUrl: null,
        previewVideoUrl: null,
        status: 'DRAFT',
        isFree: false,
        basePrice: 0,
        ratingAvg: 0,
        totalEnrollments: 0,
        isDeleted: false,
        version: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
        modules: [],
      });

    await repo.save(course);

    expect(prisma.lesson.updateMany).toHaveBeenCalledWith({
      where: { moduleId: 99n, isDeleted: false },
      data: { isDeleted: true },
    });
    expect(prisma.module.update).toHaveBeenCalledWith({
      where: { id: 99n },
      data: { isDeleted: true },
    });
  });

  it('persists domain events to outbox', async () => {
    const course = baseCourse();
    course.addModule({ title: 'M1', orderIndex: 1 });

    prisma.course.updateMany.mockResolvedValue({ count: 1 });
    prisma.course.findUnique
      .mockResolvedValueOnce({
        id: 1n,
        instructorId: 2n,
        categoryId: null,
        title: 'Course',
        subtitle: null,
        description: null,
        language: 'en',
        level: 'BEGINNER',
        thumbnailUrl: null,
        previewVideoUrl: null,
        status: 'DRAFT',
        isFree: false,
        basePrice: 0,
        ratingAvg: 0,
        totalEnrollments: 0,
        isDeleted: false,
        version: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        modules: [],
      });
    prisma.course.findFirst.mockResolvedValue({
      id: 1n,
      instructorId: 2n,
      categoryId: null,
      title: 'Course',
      subtitle: null,
      description: null,
      language: 'en',
      level: 'BEGINNER',
      thumbnailUrl: null,
      previewVideoUrl: null,
      status: 'DRAFT',
      isFree: false,
      basePrice: 0,
      ratingAvg: 0,
      totalEnrollments: 0,
      isDeleted: false,
      version: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      modules: [],
    });
    prisma.module.create.mockResolvedValue({ id: 500n });

    await repo.save(course);

    expect(outboxPublisher.publishMany).toHaveBeenCalled();
  });
});
