import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CourseExternalReferencesValidator } from '../../application/services/course-external-references.validator';

@Injectable()
export class PrismaCourseExternalReferencesValidator
  implements CourseExternalReferencesValidator
{
  constructor(private readonly prisma: PrismaService) {}

  async instructorExists(instructorId: bigint): Promise<boolean> {
    const count = await this.prisma.user.count({
      where: {
        isDeleted: false,
        userRoles: { some: { role: { name: 'INSTRUCTOR' } } },
      },
    });
    return count > 0;
  }

  async categoryExists(categoryId: bigint): Promise<boolean> {
    const tableExists = await this.categoryTableExists();
    if (!tableExists) {
      return true;
    }
    const rows = await this.prisma.$queryRaw<Array<{ id: bigint }>>(
      Prisma.sql`SELECT id FROM categories WHERE id = ${categoryId} LIMIT 1`,
    );
    return rows.length > 0;
  }

  private async categoryTableExists(): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ exists: boolean }>>(
      Prisma.sql`SELECT EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_name = 'categories'
      )`,
    );
    return rows[0]?.exists ?? false;
  }
}
