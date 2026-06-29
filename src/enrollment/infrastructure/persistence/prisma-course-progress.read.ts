import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CourseProgressReadPort } from '../../application/ports/course-progress-read.port';

@Injectable()
export class PrismaCourseProgressReadAdapter extends CourseProgressReadPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async getCompletedLessonCount(userId: string, courseId: bigint): Promise<number> {
    const row = await this.prisma.courseProgressSnapshot.findUnique({
      where: {
        userId_courseId: { userId, courseId },
      },
    });
    return row?.completedLessonCount ?? 0;
  }
}
