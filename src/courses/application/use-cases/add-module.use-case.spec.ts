import { AddModuleUseCase } from './add-module.use-case';
import { CourseOptimisticLockException } from '../../domain/exceptions/course.exceptions';
import { CourseEntity, CourseLevel, CourseStatus } from '../../domain/entities/course.entity';

function makeCourse(): CourseEntity {
  return new CourseEntity({
    id: 1n,
    instructorId: 2n,
    categoryId: null,
    title: 'c',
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
    loadedScopes: ['modules'],
  });
}

describe('AddModuleUseCase', () => {
  it('retries on optimistic lock conflict', async () => {
    const course = makeCourse();
    const saved = makeCourse();
    const module = saved.addModule({ title: 'M1', orderIndex: 1 });
    module.id = 10n;

    const repository = {
      runInTransaction: jest
        .fn()
        .mockRejectedValueOnce(new CourseOptimisticLockException(1n))
        .mockImplementation(async (work: (tx: unknown) => Promise<unknown>) =>
          work({}),
        ),
      findByIdForModuleUpdate: jest.fn().mockResolvedValue(course),
      save: jest.fn().mockResolvedValue(saved),
    } as any;
    const idempotency = {
      begin: jest.fn().mockResolvedValue(true),
      get: jest.fn().mockResolvedValue(null),
      complete: jest.fn(),
    } as any;
    const useCase = new AddModuleUseCase(repository, idempotency);

    const result = await useCase.execute({
      courseId: 1n,
      title: 'M1',
      orderIndex: 1,
    });

    expect(result.title).toBe('M1');
    expect(repository.runInTransaction).toHaveBeenCalledTimes(2);
  });

  it('returns cached idempotent response for same key', async () => {
    const repository = {
      runInTransaction: jest.fn(),
      findByIdForModuleUpdate: jest.fn(),
      save: jest.fn(),
    } as any;
    const idempotency = {
      begin: jest.fn().mockResolvedValue(false),
      get: jest.fn().mockResolvedValue({ id: '10', title: 'M1' }),
      complete: jest.fn(),
    } as any;
    const useCase = new AddModuleUseCase(repository, idempotency);

    const result = await useCase.execute({
      courseId: 1n,
      title: 'M1',
      orderIndex: 1,
      idempotencyKey: 'abc123',
    });

    expect(result).toEqual({ id: '10', title: 'M1' });
    expect(repository.runInTransaction).not.toHaveBeenCalled();
  });

  it('handles concurrent same-key requests without duplicate mutations', async () => {
    const course = makeCourse();
    const saved = makeCourse();
    const mod = saved.addModule({ title: 'M1', orderIndex: 1 });
    mod.id = 10n;

    const repository = {
      runInTransaction: jest.fn().mockImplementation((work: (tx: unknown) => Promise<unknown>) => work({})),
      findByIdForModuleUpdate: jest.fn().mockResolvedValue(course),
      save: jest.fn().mockResolvedValue(saved),
    } as any;

    const state: Record<string, { pending: boolean; value: any | null }> = {};
    const idempotency = {
      begin: jest.fn().mockImplementation(async (key: string) => {
        if (!state[key]) {
          state[key] = { pending: true, value: null };
          return true;
        }
        return false;
      }),
      get: jest.fn().mockImplementation(async (key: string) => {
        const row = state[key];
        return row && !row.pending ? row.value : null;
      }),
      complete: jest.fn().mockImplementation(async (key: string, value: any) => {
        state[key] = { pending: false, value };
      }),
    } as any;
    const useCase = new AddModuleUseCase(repository, idempotency);

    const [a, b] = await Promise.all([
      useCase.execute({
        courseId: 1n,
        title: 'M1',
        orderIndex: 1,
        idempotencyKey: 'same',
      }),
      useCase.execute({
        courseId: 1n,
        title: 'M1',
        orderIndex: 1,
        idempotencyKey: 'same',
      }),
    ]);

    expect(a.id).toBe('10');
    expect(b.id).toBe('10');
    expect(repository.runInTransaction).toHaveBeenCalledTimes(1);
  });
});
