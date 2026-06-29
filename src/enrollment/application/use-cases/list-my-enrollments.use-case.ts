import { Inject, Injectable } from '@nestjs/common';
import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';

@Injectable()
export class ListMyEnrollmentsUseCase {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollments: EnrollmentRepository,
  ) {}

  async execute(input: { userId: string }): Promise<EnrollmentEntity[]> {
    return this.enrollments.findAllByUser(input.userId);
  }
}
