import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CourseContextPort,
  LessonContext,
} from '../../application/ports/course-context.port';

/**
 * Reads lesson/module/course tables directly by value — the established
 * cross-context convention in this codebase (cf. ReviewNotificationHandler).
 * No Prisma relations into the Discussion aggregate are created.
 */
@Injectable()
export class PrismaCourseContextAdapter extends CourseContextPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async getLessonContext(lessonId: bigint): Promise<LessonContext | null> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { title: true, module: { select: { courseId: true } } },
    });
    if (!lesson) return null;
    return { courseId: lesson.module.courseId, lessonTitle: lesson.title };
  }

  async getInstructorUserId(courseId: bigint): Promise<string | null> {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { instructorId: true },
    });
    // Established convention: course.instructorId.toString() === users.id.
    return course ? course.instructorId.toString() : null;
  }

  async isCourseInstructor(courseId: bigint, userId: string): Promise<boolean> {
    const instructorUserId = await this.getInstructorUserId(courseId);
    return instructorUserId != null && instructorUserId === userId;
  }
}
