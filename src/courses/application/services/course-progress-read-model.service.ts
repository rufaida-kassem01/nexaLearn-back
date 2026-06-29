import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import type { CourseProgressReadModel } from '../read-models/course-progress.read-model';

@Injectable()
export class CourseProgressReadModelService {
  constructor(private readonly prisma: PrismaService) {}

  async getForUserCourse(
    userId: string,
    courseId: bigint,
  ): Promise<CourseProgressReadModel | null> {
    const row = await this.prisma.courseProgressSnapshot.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (!row) {
      return null;
    }
    return {
      userId: row.userId,
      courseId: row.courseId.toString(),
      completedLessonCount: row.completedLessonCount,
      lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
