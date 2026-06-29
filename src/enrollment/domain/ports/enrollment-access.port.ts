import { EnrollmentStatus } from '../enrollment-status';

export abstract class EnrollmentAccessPort {
  abstract getEnrollmentStatus(
    userId: string,
    courseId: bigint,
  ): Promise<EnrollmentStatus | null>;

  abstract isEnrolled(userId: string, courseId: bigint): Promise<boolean>;
}