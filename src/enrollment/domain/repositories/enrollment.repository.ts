import { EnrollmentEntity } from '../entities/enrollment.entity';
import { EnrollmentStatus } from '../enrollment-status';

export interface CreateEnrollmentData {
  id: string;
  userId: string;
  courseId: bigint;
  status: EnrollmentStatus;
}

export abstract class EnrollmentRepository {
  abstract create(data: CreateEnrollmentData): Promise<EnrollmentEntity>;

  abstract findById(id: string): Promise<EnrollmentEntity | null>;

  abstract findByUserAndCourse(
    userId: string,
    courseId: bigint,
  ): Promise<EnrollmentEntity | null>;

  abstract save(enrollment: EnrollmentEntity): Promise<EnrollmentEntity>;

  abstract exists(userId: string, courseId: bigint): Promise<boolean>;

  abstract findActiveByUser(userId: string, courseId: bigint): Promise<boolean>;

  abstract findAllByUser(userId: string): Promise<EnrollmentEntity[]>;
}
