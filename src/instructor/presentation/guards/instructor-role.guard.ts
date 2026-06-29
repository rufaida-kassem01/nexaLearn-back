import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class InstructorRoleGuard extends AuthGuard('jwt-access') {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authenticated = await super.canActivate(context);
    if (!authenticated) return false;

    const request = context.switchToHttp().getRequest();
    const user = request.user as { sub: string };

    const count = await this.prisma.userRole.count({
      where: {
        userId: user.sub,
        role: { name: { in: ['INSTRUCTOR', 'ADMIN'] as any } },
      },
    });

    return count > 0;
  }
}
