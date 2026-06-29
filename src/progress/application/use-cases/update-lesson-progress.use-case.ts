import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { CourseRepository } from '../../../courses/domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../../courses/domain/repositories/tokens';
import { AccessContextBuilder } from '../../../courses/application/services/access-context.builder';
import { CourseAccessService } from '../../../courses/application/services/course-access.service';
import { IDEMPOTENCY_STORE } from '../../../courses/application/services/idempotency-store';
import type { IdempotencyStore } from '../../../courses/application/services/idempotency-store';
import { LessonProgressEntity } from '../../domain/entities/lesson-progress.entity';
import type { LessonProgressRepository } from '../../domain/repositories/lesson-progress.repository';
import { LESSON_PROGRESS_REPOSITORY } from '../../domain/repositories/tokens';

const IDEMPOTENCY_TTL_SECONDS = 60 * 30;
const IDEMPOTENCY_WAIT_ATTEMPTS = 5;
const IDEMPOTENCY_WAIT_MS = 20;
const MIN_WATCH_DELTA_SECONDS = 5;
const MIN_POSITION_DELTA_SECONDS = 5;

export type UpdateLessonProgressResult = {
  id: string;
  userId: string;
  lessonId: string;
  watchedSeconds: number;
  completed: boolean;
  lastPosition: number;
  completedAt: string | null;
  updatedAt: string;
};

@Injectable()
export class UpdateLessonProgressUseCase {
  constructor(
    @Inject(LESSON_PROGRESS_REPOSITORY)
    private readonly progressRepo: LessonProgressRepository,
    @Inject(COURSE_REPOSITORY)
    private readonly courses: CourseRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
    private readonly access: CourseAccessService,
    private readonly accessContext: AccessContextBuilder,
    @Inject(IDEMPOTENCY_STORE)
    private readonly idempotency: IdempotencyStore,
  ) {}

  async execute(input: {
    userId: string;
    lessonId: bigint;
    watchedSeconds: number;
    lastPosition: number;
    idempotencyKey?: string | null;
  }): Promise<UpdateLessonProgressResult> {
    const idempotencyKey = input.idempotencyKey
      ? `progress:update-lesson:${input.userId}:${input.lessonId.toString()}:${input.idempotencyKey}`
      : null;

    if (idempotencyKey) {
      const acquired = await this.idempotency.begin(idempotencyKey, IDEMPOTENCY_TTL_SECONDS);
      if (!acquired) {
        for (let i = 0; i < IDEMPOTENCY_WAIT_ATTEMPTS; i++) {
          const cached = await this.idempotency.get<UpdateLessonProgressResult>(idempotencyKey);
          if (cached) return cached;
          await new Promise((r) => setTimeout(r, IDEMPOTENCY_WAIT_MS));
        }
      }
      const cached = await this.idempotency.get<UpdateLessonProgressResult>(idempotencyKey);
      if (cached) return cached;
    }

    const row = await this.courses.findLessonWithCourseByLessonId(input.lessonId);
    if (!row) throw new NotFoundException('Lesson not found.');
    const { course, lesson } = row;

    const enrollmentStatus = await this.enrollmentAccess.getEnrollmentStatus(
      input.userId,
      course.id,
    );
    const context = await this.accessContext.buildForCourse({
      userId: input.userId,
      course,
      enrollmentStatus,
    });

    if (!this.access.canAccessLesson({ context, course, lesson })) {
      throw new ForbiddenException('You do not have access to this lesson.');
    }

    const saved = await this.progressRepo.runInTransaction(async (tx) => {
      const existing = await this.progressRepo.findByUserAndLessonForUpdate(
        input.userId,
        input.lessonId,
        tx,
      );

      const progress =
        existing ??
        LessonProgressEntity.start({
          userId: input.userId,
          lessonId: input.lessonId,
        });

      if (!existing) {
        progress.emitStartedEvent({ courseId: course.id });
      }

      // Lightweight backpressure: ignore tiny progress ticks (keep eventual correctness).
      // We still allow completion via threshold once duration is reached.
      if (existing) {
        const nextWatched = Math.max(0, Math.floor(input.watchedSeconds));
        const nextPos = Math.max(0, Math.floor(input.lastPosition));
        const watchedDelta = nextWatched - existing.watchedSeconds;
        const posDelta = nextPos - existing.lastPosition;
        const wouldComplete =
          !existing.completed &&
          lesson.durationSecs != null &&
          lesson.durationSecs > 0 &&
          nextWatched >= Math.ceil(lesson.durationSecs * 0.8);

        if (
          !wouldComplete &&
          watchedDelta > 0 &&
          watchedDelta < MIN_WATCH_DELTA_SECONDS &&
          posDelta >= 0 &&
          posDelta < MIN_POSITION_DELTA_SECONDS
        ) {
          return existing;
        }
      }

      progress.updateProgress({
        seconds: input.watchedSeconds,
        lastPosition: input.lastPosition,
        courseId: course.id,
        lessonDurationSecs: lesson.durationSecs ?? null,
      });

      try {
        return await this.progressRepo.save(progress, tx);
      } catch (err: any) {
        // Unique constraint retry path under racing "start" creates: reload then update
        const reloaded = await this.progressRepo.findByUserAndLessonForUpdate(
          input.userId,
          input.lessonId,
          tx,
        );
        if (!reloaded) throw err;
        reloaded.updateProgress({
          seconds: input.watchedSeconds,
          lastPosition: input.lastPosition,
          courseId: course.id,
          lessonDurationSecs: lesson.durationSecs ?? null,
        });
        return await this.progressRepo.save(reloaded, tx);
      }
    });

    const result: UpdateLessonProgressResult = {
      id: saved.id!,
      userId: saved.userId,
      lessonId: saved.lessonId.toString(),
      watchedSeconds: saved.watchedSeconds,
      completed: saved.completed,
      lastPosition: saved.lastPosition,
      completedAt: saved.completedAt?.toISOString() ?? null,
      updatedAt: saved.updatedAt.toISOString(),
    };

    if (idempotencyKey) {
      await this.idempotency.complete(idempotencyKey, result, IDEMPOTENCY_TTL_SECONDS);
      return (await this.idempotency.get<UpdateLessonProgressResult>(idempotencyKey)) ?? result;
    }
    return result;
  }
}

