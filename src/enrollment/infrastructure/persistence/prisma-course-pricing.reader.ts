import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CoursePricingReader } from '../../application/ports/course-pricing.port';

@Injectable()
export class PrismaCoursePricingReader extends CoursePricingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isFreeCourse(courseId: bigint): Promise<boolean> {
    const row = await this.prisma.course.findFirst({
      where: { id: courseId, isDeleted: false },
      select: { isFree: true },
    });
    return row?.isFree ?? false;
  }
}
