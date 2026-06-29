import { Injectable } from '@nestjs/common';
import { ActivateEnrollmentUseCase } from './activate-enrollment.use-case';
import { EnrollmentResponseDto } from '../dtos/enrollment-response.dto';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { Inject } from '@nestjs/common';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';
import { EnrollmentNotFoundException } from '../../domain/exceptions/enrollment.exceptions';

/**
 * Payment gateway confirmed funds. This is the production-grade PENDING → ACTIVE transition.
 * (Kept separate from the old simulation-based ConfirmEnrollmentPaymentUseCase.)
 */
@Injectable()
export class ActivateEnrollmentFromPaymentUseCase {
  constructor(
    private readonly activateEnrollmentUseCase: ActivateEnrollmentUseCase,
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: EnrollmentRepository,
  ) {}

  async execute(input: {
    userId: string;
    courseId: bigint;
    performedBy?: string;
    paidAt?: Date;
  }): Promise<EnrollmentResponseDto> {
    const enrollment = await this.enrollmentRepository.findByUserAndCourse(
      input.userId,
      input.courseId,
    );
    if (!enrollment) {
      throw new EnrollmentNotFoundException({
        userId: input.userId,
        courseId: input.courseId,
      });
    }
    return this.activateEnrollmentUseCase.execute({
      enrollmentId: enrollment.id,
      performedBy: input.performedBy ?? 'system',
    });
  }
}

