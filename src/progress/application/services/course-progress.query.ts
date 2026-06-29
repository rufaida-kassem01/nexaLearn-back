import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

export type CourseProgressViewDto = {
  userId: string;
  courseId: string;
  totalLessons: number;
  completedLessons: number;
  progressPercentage: number;
  updatedAt: string;
};

@Injectable()
export class CourseProgressQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async getCourseProgress(userId: string, courseId: bigint): Promise<CourseProgressViewDto | null> {
    const row = await this.prisma.courseProgressView.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (!row) return null;
    return {
      userId: row.userId,
      courseId: row.courseId.toString(),
      totalLessons: row.totalLessons,
      completedLessons: row.completedLessons,
      progressPercentage: row.progressPercentage,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

