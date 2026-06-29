import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';

@Injectable()
export class CourseInstructorGuard implements CanActivate {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: CourseRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      user?: { sub?: string };
      params?: { courseId?: string };
      body?: { instructorId?: string };
    }>();

    const userId = request.user?.sub;
    if (!userId) {
      return false;
    }

    const courseIdParam = request.params?.courseId;
    if (courseIdParam) {
      if (!/^\d+$/.test(courseIdParam)) {
        return false;
      }
      const course = await this.courseRepository.findById(BigInt(courseIdParam));
      if (!course) {
        throw new NotFoundException('Course not found.');
      }
      if (course.instructorId.toString() !== userId) {
        throw new ForbiddenException('Only the course instructor may perform this action.');
      }
      return true;
    }

    const instructorId = request.body?.instructorId;
    if (!instructorId || !/^\d+$/.test(String(instructorId))) {
      return false;
    }
    if (String(instructorId) !== userId) {
      throw new ForbiddenException('instructorId must match the authenticated user.');
    }
    return true;
  }
}
