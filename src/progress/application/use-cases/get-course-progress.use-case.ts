import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CourseRepository } from '../../../courses/domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../../courses/domain/repositories/tokens';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { AccessContextBuilder } from '../../../courses/application/services/access-context.builder';
import { CourseAccessService } from '../../../courses/application/services/course-access.service';
import { CourseProgressQueryService, CourseProgressViewDto } from '../services/course-progress.query';

@Injectable()
export class GetCourseProgressUseCase {
  constructor(
    private readonly query: CourseProgressQueryService,
    @Inject(COURSE_REPOSITORY) private readonly courses: CourseRepository,
    @Inject(ENROLLMENT_ACCESS_PORT) private readonly enrollmentAccess: EnrollmentAccessPort,
    private readonly accessContext: AccessContextBuilder,
    private readonly access: CourseAccessService,
  ) {}

  async execute(input: { userId: string; courseId: bigint }): Promise<CourseProgressViewDto | null> {
    const course = await this.courses.findById(input.courseId);
    if (!course) throw new NotFoundException('Course not found.');

    const enrollmentStatus = await this.enrollmentAccess.getEnrollmentStatus(
      input.userId,
      input.courseId,
    );
    const context = await this.accessContext.buildForCourse({
      userId: input.userId,
      course,
      enrollmentStatus,
    });
    if (!this.access.canAccessCourseContent({ context, course })) {
      throw new ForbiddenException('Access denied.');
    }
    return this.query.getCourseProgress(input.userId, input.courseId);
  }
}

