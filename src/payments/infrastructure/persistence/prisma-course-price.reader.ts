import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CoursePriceReader } from '../../application/ports/course-price.reader';

@Injectable()
export class PrismaCoursePriceReader extends CoursePriceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async getPrice(courseId: bigint): Promise<{ amount: number; currency: string; isFree: boolean } | null> {
    const row = await this.prisma.coursePrice.findUnique({ where: { courseId } });
    if (!row) return null;
    return { amount: row.amount, currency: row.currency, isFree: row.isFree };
  }
}

