import { Inject, Injectable } from '@nestjs/common';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';

@Injectable()
export class CheckEnrollmentAccessUseCase {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: EnrollmentRepository,
  ) {}

  async execute(input: { userId: string; courseId: bigint }): Promise<boolean> {
    return this.enrollmentRepository.findActiveByUser(input.userId, input.courseId);
  }
}
