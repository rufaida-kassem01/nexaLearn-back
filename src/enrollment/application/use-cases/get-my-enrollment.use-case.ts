import { Inject, Injectable } from '@nestjs/common';
import { EnrollmentNotFoundException } from '../../domain/exceptions/enrollment.exceptions';
import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';

@Injectable()
export class GetMyEnrollmentUseCase {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollments: EnrollmentRepository,
  ) {}

  async execute(input: { userId: string; courseId: bigint }): Promise<EnrollmentEntity> {
    const row = await this.enrollments.findByUserAndCourse(input.userId, input.courseId);
    if (!row) {
      throw new EnrollmentNotFoundException({
        userId: input.userId,
        courseId: input.courseId,
      });
    }
    return row;
  }
}
