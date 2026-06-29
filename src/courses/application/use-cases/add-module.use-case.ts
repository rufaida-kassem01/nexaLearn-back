import { Inject, Injectable } from '@nestjs/common';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';
import { AddModuleDto } from '../dtos/add-module.dto';
import { CourseNotFoundException } from '../../domain/exceptions/course.exceptions';
import { ModuleResponseDto } from '../dtos/course-response.dto';
import { IDEMPOTENCY_STORE } from '../services/idempotency-store';
import type { IdempotencyStore } from '../services/idempotency-store';
import { withOptimisticRetry } from '../utils/with-optimistic-retry';

const IDEMPOTENCY_TTL_SECONDS = 60 * 30;
const IDEMPOTENCY_WAIT_ATTEMPTS = 5;
const IDEMPOTENCY_WAIT_MS = 20;

@Injectable()
export class AddModuleUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: CourseRepository,
    @Inject(IDEMPOTENCY_STORE)
    private readonly idempotencyStore: IdempotencyStore,
  ) {}

  async execute(dto: AddModuleDto): Promise<ModuleResponseDto> {
    const idempotencyKey = dto.idempotencyKey
      ? `courses:add-module:${dto.courseId.toString()}:${dto.idempotencyKey}`
      : null;
    if (idempotencyKey) {
      const acquired = await this.idempotencyStore.begin(
        idempotencyKey,
        IDEMPOTENCY_TTL_SECONDS,
      );
      if (!acquired) {
        for (let i = 0; i < IDEMPOTENCY_WAIT_ATTEMPTS; i++) {
          const cached = await this.idempotencyStore.get<ModuleResponseDto>(
            idempotencyKey,
          );
          if (cached) return cached;
          await new Promise((r) => setTimeout(r, IDEMPOTENCY_WAIT_MS));
        }
      }
      const cached = await this.idempotencyStore.get<ModuleResponseDto>(
        idempotencyKey,
      );
      if (cached) return cached;
    }

    const result = await withOptimisticRetry(() =>
      this.courseRepository.runInTransaction(async (tx) => {
      const course = await this.courseRepository.findByIdForModuleUpdate(
        dto.courseId,
        tx,
      );
      if (!course) {
        throw new CourseNotFoundException(dto.courseId);
      }

      const existing = course
        .getModules()
        .find((m) => m.orderIndex === dto.orderIndex && m.title === dto.title);
      if (existing) {
        return ModuleResponseDto.fromEntity(existing);
      }

      course.addModule({
        title: dto.title,
        description: dto.description,
        orderIndex: dto.orderIndex,
        isPublished: dto.isPublished,
      });

      const saved = await this.courseRepository.save(course, tx);
      const module = saved
        .getModules()
        .find((m) => m.orderIndex === dto.orderIndex && m.title === dto.title);
      if (!module) {
        throw new Error('New module was not persisted.');
      }
      return ModuleResponseDto.fromEntity(module);
      }),
    );

    if (idempotencyKey) {
      await this.idempotencyStore.complete(
        idempotencyKey,
        result,
        IDEMPOTENCY_TTL_SECONDS,
      );
      const stored =
        (await this.idempotencyStore.get<ModuleResponseDto>(idempotencyKey)) ??
        result;
      return stored;
    }
    return result;
  }
}
