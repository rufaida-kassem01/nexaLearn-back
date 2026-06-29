import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * Cross-context read helper: resolves the owning course of a lesson. Quizzes
 * attach to lessons (Courses context) but enrollment/certificate checks key off
 * the course, so the assessment use-cases need this bridge. Reads only.
 */
@Injectable()
export class LessonCourseResolver {
  constructor(private readonly prisma: PrismaService) {}

  /** The courseId that owns this lesson, or null if the lesson does not exist. */
  async resolveCourseId(lessonId: bigint): Promise<bigint | null> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { module: { select: { courseId: true } } },
    });
    return lesson?.module?.courseId ?? null;
  }

  async lessonBelongsToCourse(lessonId: bigint, courseId: bigint): Promise<boolean> {
    const resolved = await this.resolveCourseId(lessonId);
    return resolved != null && resolved === courseId;
  }
}
