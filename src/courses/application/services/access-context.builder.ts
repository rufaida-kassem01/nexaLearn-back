import { Injectable } from '@nestjs/common';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { CourseEntity } from '../../domain/entities/course.entity';
import { PrismaUserAdminReader } from '../../infrastructure/access/prisma-user-admin.reader';
import type { CourseAccessContext } from './access-context.types';

@Injectable()
export class AccessContextBuilder {
  constructor(private readonly userAdmin: PrismaUserAdminReader) {}

  async buildForCourse(input: {
    userId: string | null;
    course: CourseEntity;
    enrollmentStatus?: EnrollmentStatus | null;
  }): Promise<CourseAccessContext> {
    const { userId, course, enrollmentStatus } = input;

    if (!userId) {
      return {
        viewerUserId: null,
        isAdmin: false,
        isInstructorForCourse: false,
        hasEnrollment: false,
        enrollmentIsActive: false,
      };
    }
    const isAdmin = await this.userAdmin.userHasAdminRole(userId);
    const isInstructorForCourse = course.instructorId.toString() === userId;
    return {
      viewerUserId: userId,
      isAdmin,
      isInstructorForCourse,
      hasEnrollment: enrollmentStatus != null,
      enrollmentIsActive: enrollmentStatus === EnrollmentStatus.ACTIVE,
    };
  }
}
