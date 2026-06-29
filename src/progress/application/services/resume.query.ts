import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

export type ResumeViewDto = {
  userId: string;
  courseId: string;
  lastLessonId: string;
  lastPosition: number;
  updatedAt: string;
};

@Injectable()
export class ResumeQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async getResume(userId: string, courseId: bigint): Promise<ResumeViewDto | null> {
    const row = await this.prisma.resumeView.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (!row) return null;
    return {
      userId: row.userId,
      courseId: row.courseId.toString(),
      lastLessonId: row.lastLessonId.toString(),
      lastPosition: row.lastPosition,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

