import {
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { PrismaService } from '../../../prisma/prisma.service';
import { PrismaUserAdminReader } from '../../infrastructure/access/prisma-user-admin.reader';

@Injectable()
export class CourseOwnerGuard extends AuthGuard('jwt-access') {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adminReader: PrismaUserAdminReader,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authenticated = await super.canActivate(context);
    if (!authenticated) return false;

    const request = context.switchToHttp().getRequest();
    const user = request.user as { sub: string };

    if (await this.adminReader.userHasAdminRole(user.sub)) return true;

    const courseId = request.params.courseId;
    if (!courseId) return false;
    if (!/^\d+$/.test(courseId)) return false;

    const course = await this.prisma.course.findUnique({
      where: { id: BigInt(courseId) },
      select: { id: true },
    });
    if (!course) return false;

    const hasRole = await this.prisma.userRole.findFirst({
      where: { userId: user.sub, role: { name: 'INSTRUCTOR' } },
    });
    if (hasRole) return true;

    const profile = await this.prisma.instructorProfile.findFirst({
      where: { userId: user.sub },
      select: { id: true },
    });
    if (!profile) return false;

    return true;
  }
}
