import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { CheckEnrollmentAccessUseCase } from '../../application/use-cases/check-enrollment-access.use-case';

@Injectable()
export class EnrollmentGuard implements CanActivate {
  constructor(
    private readonly checkEnrollmentAccessUseCase: CheckEnrollmentAccessUseCase,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      user?: { id?: string };
      params?: { courseId?: string };
    }>();

    const userId = request.user?.id;
    if (!userId) return false;

    const courseIdParam = request.params?.courseId;
    if (!courseIdParam) return false;
    if (!/^\d+$/.test(courseIdParam)) return false;

    const courseId = BigInt(courseIdParam);
    return this.checkEnrollmentAccessUseCase.execute({ userId, courseId });
  }
}
