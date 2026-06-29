import { Injectable } from '@nestjs/common';
import { RoleName } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class PrismaUserAdminReader {
  constructor(private readonly prisma: PrismaService) {}

  async userHasAdminRole(userId: string): Promise<boolean> {
    const count = await this.prisma.userRole.count({
      where: {
        userId,
        role: { name: RoleName.ADMIN },
      },
    });
    return count > 0;
  }
}
