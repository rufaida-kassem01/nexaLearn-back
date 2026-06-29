import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CourseExistsReader } from '../../application/ports/course-exists.port';

@Injectable()
export class PrismaCourseExistsReader extends CourseExistsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async existsById(courseId: bigint): Promise<boolean> {
    const count = await this.prisma.course.count({
      where: { id: courseId, isDeleted: false },
    });
    return count > 0;
  }
}
