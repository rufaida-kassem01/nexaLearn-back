import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CourseIndexSourcePort,
  CourseIndexSourceRecord,
} from '../../application/ports/course-index-source.port';

@Injectable()
export class PrismaCourseIndexSourceReader extends CourseIndexSourcePort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findPublishedCourseForIndex(
    courseId: bigint,
  ): Promise<CourseIndexSourceRecord | null> {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        status: 'PUBLISHED',
        isDeleted: false,
      },
    });

    if (!course) return null;

    return {
      courseId: course.id,
      title: course.title,
      description: course.description ?? null,
      instructorId: course.instructorId,
      categoryId: course.categoryId ?? null,
      language: course.language,
      level: course.level,
      priceInCents: course.isFree
        ? 0
        : Math.max(0, Math.round(Number(course.basePrice) * 100)),
      enrollmentCount: course.totalEnrollments,
      ratingAvg: Number(course.ratingAvg),
      thumbnailUrl: course.thumbnailUrl ?? null,
      status: course.status,
      isDeleted: course.isDeleted,
      publishedAt: course.updatedAt,
    };
  }
}
