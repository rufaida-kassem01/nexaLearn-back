import { Inject, Injectable } from '@nestjs/common';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';
import { AddLessonDto } from '../dtos/add-lesson.dto';
import { CourseNotFoundException } from '../../domain/exceptions/course.exceptions';
import { LessonResponseDto } from '../dtos/course-response.dto';
import { IDEMPOTENCY_STORE } from '../services/idempotency-store';
import type { IdempotencyStore } from '../services/idempotency-store';
import { withOptimisticRetry } from '../utils/with-optimistic-retry';

const IDEMPOTENCY_TTL_SECONDS = 60 * 30;
const IDEMPOTENCY_WAIT_ATTEMPTS = 5;
const IDEMPOTENCY_WAIT_MS = 20;

@Injectable()
export class AddLessonUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: CourseRepository,
    @Inject(IDEMPOTENCY_STORE)
    private readonly idempotencyStore: IdempotencyStore,
  ) {}

  async execute(dto: AddLessonDto): Promise<LessonResponseDto> {
    const idempotencyKey = dto.idempotencyKey
      ? `courses:add-lesson:${dto.courseId.toString()}:${dto.moduleId.toString()}:${dto.idempotencyKey}`
      : null;
    if (idempotencyKey) {
      const acquired = await this.idempotencyStore.begin(
        idempotencyKey,
        IDEMPOTENCY_TTL_SECONDS,
      );
      if (!acquired) {
        for (let i = 0; i < IDEMPOTENCY_WAIT_ATTEMPTS; i++) {
          const cached = await this.idempotencyStore.get<LessonResponseDto>(
            idempotencyKey,
          );
          if (cached) return cached;
          await new Promise((r) => setTimeout(r, IDEMPOTENCY_WAIT_MS));
        }
      }
      const cached = await this.idempotencyStore.get<LessonResponseDto>(
        idempotencyKey,
      );
      if (cached) return cached;
    }

    const result = await withOptimisticRetry(() =>
      this.courseRepository.runInTransaction(async (tx) => {
      const course = await this.courseRepository.findByIdForLessonUpdate(
        dto.courseId,
        dto.moduleId,
        tx,
      );
      if (!course) {
        throw new CourseNotFoundException(dto.courseId);
      }

      const existingModule = course.getModules().find((m) => m.id === dto.moduleId);
      const existing = existingModule
        ?.getLessons()
        .find((l) => l.orderIndex === dto.orderIndex && l.title === dto.title);
      if (existing) {
        return LessonResponseDto.fromEntity(existing);
      }

      course.addLesson(dto.moduleId, {
        title: dto.title,
        contentType: dto.contentType,
        contentUrl: dto.contentUrl,
        durationSecs: dto.durationSecs,
        orderIndex: dto.orderIndex,
        isPreview: dto.isPreview,
        isPublished: dto.isPublished,
        transcript: dto.transcript,
      });

      const saved = await this.courseRepository.save(course, tx);
      const module = saved.getModules().find((m) => m.id === dto.moduleId);
      const lesson = module
        ?.getLessons()
        .find((l) => l.orderIndex === dto.orderIndex && l.title === dto.title);
      if (!lesson) {
        throw new Error('New lesson was not persisted.');
      }
      return LessonResponseDto.fromEntity(lesson);
      }),
    );

    if (idempotencyKey) {
      await this.idempotencyStore.complete(
        idempotencyKey,
        result,
        IDEMPOTENCY_TTL_SECONDS,
      );
      const stored =
        (await this.idempotencyStore.get<LessonResponseDto>(idempotencyKey)) ??
        result;
      return stored;
    }
    return result;
  }
}
