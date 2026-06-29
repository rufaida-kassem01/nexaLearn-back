import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, OutboxStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { LessonViewedEvent } from '../../../progress/domain/events/progress.events';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { LessonEntity } from '../../domain/entities/lesson.entity';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';
import { AccessContextBuilder } from '../services/access-context.builder';
import { CourseAccessService } from '../services/course-access.service';

@Injectable()
export class GetLessonForUserUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courses: CourseRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
    private readonly access: CourseAccessService,
    private readonly accessContext: AccessContextBuilder,
    private readonly prisma: PrismaService,
  ) {}

  async execute(input: {
    lessonId: bigint;
    userId: string | null;
  }): Promise<LessonEntity> {
    const row = await this.courses.findLessonWithCourseByLessonId(input.lessonId);
    if (!row) {
      throw new NotFoundException('Lesson not found.');
    }
    const { course, lesson } = row;

    const enrollmentStatus =
      input.userId != null
        ? await this.enrollmentAccess.getEnrollmentStatus(input.userId, course.id)
        : null;

    const context = await this.accessContext.buildForCourse({
      userId: input.userId,
      course,
      enrollmentStatus,
    });

    if (!this.access.canAccessLesson({ context, course, lesson })) {
      throw new ForbiddenException('You do not have access to this lesson.');
    }

    // Emit LessonViewedEvent on first authenticated access (idempotent via unique(userId, lessonId)).
    if (input.userId) {
      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.lessonView.findUnique({
          where: { userId_lessonId: { userId: input.userId!, lessonId: lesson.id! } },
        });
        if (existing) return;

        await tx.lessonView.create({
          data: { userId: input.userId!, lessonId: lesson.id! },
        });

        const viewed = new LessonViewedEvent({
          userId: input.userId!,
          courseId: course.id.toString(),
          lessonId: lesson.id!.toString(),
          viewedAt: new Date().toISOString(),
        });
        await tx.outboxEvent.create({
          data: {
            id: viewed.id,
            eventName: viewed.eventName,
            payload: viewed as unknown as Prisma.InputJsonValue,
            status: OutboxStatus.PENDING,
            retries: 0,
          },
        });
      });
    }

    return lesson;
  }
}
