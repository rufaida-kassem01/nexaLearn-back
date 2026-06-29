import { Test, TestingModule } from '@nestjs/testing';
import {
  CourseEntity,
  CourseLevel,
  CourseStatus,
} from '../../domain/entities/course.entity';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';
import { CreateCourseDto } from '../dtos/create-course.dto';
import { COURSE_EXTERNAL_REFERENCES_VALIDATOR } from '../services/course-external-references.validator';
import { CreateCourseUseCase } from './create-course.use-case';

const makeCourseEntity = (
  overrides: Partial<CourseEntity> = {},
): CourseEntity =>
  new CourseEntity({
    id: 1n,
    instructorId: 42n,
    categoryId: null,
    title: 'Test Course',
    subtitle: null,
    description: null,
    language: 'en',
    level: CourseLevel.ALL_LEVELS,
    thumbnailUrl: null,
    previewVideoUrl: null,
    status: CourseStatus.DRAFT,
    isFree: false,
    basePrice: 0,
    ratingAvg: 0,
    totalEnrollments: 0,
    isDeleted: false,
    version: 0,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  });

describe('CreateCourseUseCase', () => {
  let useCase: CreateCourseUseCase;
  let courseRepository: jest.Mocked<any>;
  let referencesValidator: jest.Mocked<any>;

  beforeEach(async () => {
    courseRepository = {
      runInTransaction: jest.fn(),
      create: jest.fn(),
      findById: jest.fn(),
      findByIdWithStructure: jest.fn(),
      findByIdForModuleUpdate: jest.fn(),
      findByIdForLessonUpdate: jest.fn(),
      save: jest.fn(),
      exists: jest.fn(),
      findMany: jest.fn(),
      findManyWithStructure: jest.fn(),
    };
    referencesValidator = {
      instructorExists: jest.fn().mockResolvedValue(true),
      categoryExists: jest.fn().mockResolvedValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreateCourseUseCase,
        { provide: COURSE_REPOSITORY, useValue: courseRepository },
        {
          provide: COURSE_EXTERNAL_REFERENCES_VALIDATOR,
          useValue: referencesValidator,
        },
      ],
    }).compile();

    useCase = module.get<CreateCourseUseCase>(CreateCourseUseCase);
  });

  describe('execute — happy path', () => {
    it('should create a course and return a CourseResponseDto', async () => {
      const dto: CreateCourseDto = {
        instructorId: 42n,
        title: 'Mastering NestJS',
        isFree: false,
        basePrice: 49.99,
      };

      courseRepository.create.mockResolvedValue(
        makeCourseEntity({
          instructorId: 42n,
          title: 'Mastering NestJS',
          basePrice: 49.99,
        }),
      );

      const result = await useCase.execute(dto);

      expect(result.title).toBe('Mastering NestJS');
      expect(result.id).toBe('1');
      expect(result.instructorId).toBe('42');
      expect(result.basePrice).toBe(49.99);
      expect(result.status).toBe(CourseStatus.DRAFT);
    });

    it('should default language to "en" when not provided', async () => {
      courseRepository.create.mockResolvedValue(makeCourseEntity());

      await useCase.execute({ instructorId: 1n, title: 'Some Course' });

      expect(courseRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ language: 'en' }),
      );
    });

    it('should forward all optional fields when provided', async () => {
      const dto: CreateCourseDto = {
        instructorId: 5n,
        categoryId: 2n,
        title: 'Advanced TypeScript',
        subtitle: 'Go deep into TS',
        language: 'fr',
        level: CourseLevel.ADVANCED,
        isFree: true,
        basePrice: 0,
      };

      courseRepository.create.mockResolvedValue(makeCourseEntity());

      await useCase.execute(dto);

      expect(courseRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          categoryId: 2n,
          subtitle: 'Go deep into TS',
          language: 'fr',
          isFree: true,
        }),
      );
    });
  });

  describe('execute — repository interaction', () => {
    it('should call courseRepository.create exactly once', async () => {
      courseRepository.create.mockResolvedValue(makeCourseEntity());

      await useCase.execute({ instructorId: 1n, title: 'Single Call' });

      expect(courseRepository.create).toHaveBeenCalledTimes(1);
    });

    it('should propagate repository errors', async () => {
      courseRepository.create.mockRejectedValue(
        new Error('DB connection failed'),
      );

      await expect(
        useCase.execute({ instructorId: 1n, title: 'Will Fail' }),
      ).rejects.toThrow('DB connection failed');
    });
  });

  describe('execute — bigint serialisation', () => {
    it('should return id and instructorId as strings', async () => {
      courseRepository.create.mockResolvedValue(
        makeCourseEntity({ id: 123n, instructorId: 99n }),
      );

      const result = await useCase.execute({
        instructorId: 99n,
        title: 'Bigint Test',
      });

      expect(typeof result.id).toBe('string');
      expect(result.id).toBe('123');
      expect(result.instructorId).toBe('99');
    });
  });
});
