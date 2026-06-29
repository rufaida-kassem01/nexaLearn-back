import {
  CourseEntity,
  CourseLevel,
  CourseStatus,
} from '../../domain/entities/course.entity';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { ListCoursesUseCase } from './list-courses.use-case';

const makeCourse = (id: bigint): CourseEntity =>
  new CourseEntity({
    id,
    instructorId: 10n,
    categoryId: null,
    title: `Course ${id.toString()}`,
    subtitle: null,
    description: null,
    language: 'en',
    level: CourseLevel.ALL_LEVELS,
    thumbnailUrl: null,
    previewVideoUrl: null,
    status: CourseStatus.PUBLISHED,
    isFree: false,
    basePrice: 49,
    ratingAvg: 0,
    totalEnrollments: 0,
    isDeleted: false,
    version: 0,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    modules: [],
  });

describe('ListCoursesUseCase', () => {
  let courseRepository: jest.Mocked<Pick<CourseRepository, 'findPageWithStructure'>>;
  let useCase: ListCoursesUseCase;

  beforeEach(() => {
    courseRepository = {
      findPageWithStructure: jest.fn(),
    };
    useCase = new ListCoursesUseCase(courseRepository as unknown as CourseRepository);
  });

  it('returns the first page with nextCursor set when no cursor is provided', async () => {
    // Arrange
    courseRepository.findPageWithStructure.mockResolvedValue([
      makeCourse(1n),
      makeCourse(2n),
      makeCourse(3n),
    ]);

    // Act
    const result = await useCase.execute({ limit: 2 });

    // Assert
    expect(courseRepository.findPageWithStructure).toHaveBeenCalledWith({
      limit: 3,
      cursor: null,
    });
    expect(result.items.map((course) => course.id)).toEqual(['1', '2']);
    expect(result.nextCursor).toBe('2');
    expect(result.hasMore).toBe(true);
  });

  it('returns the next page starting after the cursor', async () => {
    // Arrange
    courseRepository.findPageWithStructure.mockResolvedValue([
      makeCourse(3n),
      makeCourse(4n),
      makeCourse(5n),
    ]);

    // Act
    const result = await useCase.execute({ limit: 2, cursor: 2n });

    // Assert
    expect(courseRepository.findPageWithStructure).toHaveBeenCalledWith({
      limit: 3,
      cursor: 2n,
    });
    expect(result.items.map((course) => course.id)).toEqual(['3', '4']);
    expect(result.nextCursor).toBe('4');
    expect(result.hasMore).toBe(true);
  });

  it('returns null nextCursor and hasMore false on the last page', async () => {
    // Arrange
    courseRepository.findPageWithStructure.mockResolvedValue([makeCourse(5n)]);

    // Act
    const result = await useCase.execute({ limit: 2, cursor: 4n });

    // Assert
    expect(result.items.map((course) => course.id)).toEqual(['5']);
    expect(result.nextCursor).toBeNull();
    expect(result.hasMore).toBe(false);
  });

  it('respects the requested limit', async () => {
    // Arrange
    courseRepository.findPageWithStructure.mockResolvedValue([
      makeCourse(1n),
      makeCourse(2n),
    ]);

    // Act
    const result = await useCase.execute({ limit: 1 });

    // Assert
    expect(courseRepository.findPageWithStructure).toHaveBeenCalledWith({
      limit: 2,
      cursor: null,
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].id).toBe('1');
    expect(result.nextCursor).toBe('1');
    expect(result.hasMore).toBe(true);
  });
});
