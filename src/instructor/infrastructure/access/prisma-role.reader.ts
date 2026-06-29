import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { RoleReader } from '../../application/ports/role-reader';

@Injectable()
export class PrismaRoleReader implements RoleReader {
  constructor(private readonly prisma: PrismaService) {}

  async isAdmin(userId: string): Promise<boolean> {
    const count = await this.prisma.userRole.count({
      where: {
        userId,
        role: { name: 'ADMIN' as any },
      },
    });
    return count > 0;
  }

  async hasRole(userId: string, roleName: string): Promise<boolean> {
    const count = await this.prisma.userRole.count({
      where: {
        userId,
        role: { name: roleName as any },
      },
    });
    return count > 0;
  }
}
