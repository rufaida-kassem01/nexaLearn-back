import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { RoleReader } from '../../application/ports/role-reader';

@Injectable()
export class AdminRoleGuard extends AuthGuard('jwt-access') {
  constructor(private readonly roleReader: RoleReader) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const authenticated = await super.canActivate(context);
    if (!authenticated) return false;

    const request = context.switchToHttp().getRequest();
    const user = request.user as { sub: string };

    return this.roleReader.isAdmin(user.sub);
  }
}
