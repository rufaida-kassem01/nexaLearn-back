import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { CourseRepository } from '../../../courses/domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../../courses/domain/repositories/tokens';
import { AccessContextBuilder } from '../../../courses/application/services/access-context.builder';
import { CourseAccessService } from '../../../courses/application/services/course-access.service';
import type { LessonProgressRepository } from '../../domain/repositories/lesson-progress.repository';
import { LESSON_PROGRESS_REPOSITORY } from '../../domain/repositories/tokens';

export type LessonProgressReadModel = {
  id: string;
  userId: string;
  lessonId: string;
  watchedSeconds: number;
  completed: boolean;
  lastPosition: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class GetLessonProgressUseCase {
  constructor(
    @Inject(LESSON_PROGRESS_REPOSITORY)
    private readonly progressRepo: LessonProgressRepository,
    @Inject(COURSE_REPOSITORY)
    private readonly courses: CourseRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
    private readonly access: CourseAccessService,
    private readonly accessContext: AccessContextBuilder,
  ) {}

  async execute(input: { userId: string; lessonId: bigint }): Promise<LessonProgressReadModel | null> {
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

    const progress = await this.progressRepo.findByUserAndLesson(input.userId, input.lessonId);
    if (!progress) return null;
    return {
      id: progress.id!,
      userId: progress.userId,
      lessonId: progress.lessonId.toString(),
      watchedSeconds: progress.watchedSeconds,
      completed: progress.completed,
      lastPosition: progress.lastPosition,
      completedAt: progress.completedAt?.toISOString() ?? null,
      createdAt: progress.createdAt.toISOString(),
      updatedAt: progress.updatedAt.toISOString(),
    };
  }
}

