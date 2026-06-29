import { Inject, Injectable } from '@nestjs/common';
import { EnrollmentAccessPort } from '../../domain/ports/enrollment-access.port';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';
import { EnrollmentStatus } from '../../domain/enrollment-status';

@Injectable()
export class EnrollmentAccessPortAdapter implements EnrollmentAccessPort {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: EnrollmentRepository,
  ) {}

  async getEnrollmentStatus(
    userId: string,
    courseId: bigint,
  ): Promise<EnrollmentStatus | null> {
    const enrollment = await this.enrollmentRepository.findByUserAndCourse(
      userId,
      courseId,
    );
    return enrollment?.status ?? null;
  }

  async isEnrolled(userId: string, courseId: bigint): Promise<boolean> {
    return (await this.getEnrollmentStatus(userId, courseId)) === EnrollmentStatus.ACTIVE;
  }
}