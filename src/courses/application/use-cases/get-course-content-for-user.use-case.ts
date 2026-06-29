import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';
import { AccessContextBuilder } from '../services/access-context.builder';
import { CourseAccessService } from '../services/course-access.service';
import { CourseContentQueryService } from '../services/course-content-query.service';
import type { CourseContentForUserResult } from '../services/course-content-query.service';

@Injectable()
export class GetCourseContentForUserUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courses: CourseRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
    private readonly access: CourseAccessService,
    private readonly accessContext: AccessContextBuilder,
    private readonly contentQuery: CourseContentQueryService,
  ) {}

  async execute(input: {
    courseId: bigint;
    userId: string | null;
  }): Promise<CourseContentForUserResult> {
    const course = await this.courses.findByIdWithStructure(input.courseId);
    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    const enrollmentStatus =
      input.userId != null
        ? await this.enrollmentAccess.getEnrollmentStatus(input.userId, input.courseId)
        : null;

    const context = await this.accessContext.buildForCourse({
      userId: input.userId,
      course,
      enrollmentStatus,
    });

    if (!this.access.canAccessCourseContent({ context, course })) {
      throw new ForbiddenException('You do not have access to this course content.');
    }

    return this.contentQuery.projectForUser(course, context);
  }
}
