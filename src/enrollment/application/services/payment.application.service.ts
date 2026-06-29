import { Inject, Injectable } from '@nestjs/common';
import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';
import { ActivateEnrollmentFromPaymentUseCase } from '../use-cases/activate-enrollment-from-payment.use-case';

/**
 * Payment orchestration lives here — enrollment aggregate is updated, but card/network
 * integrations would plug in as separate adapters later (Stripe, PayPal, etc.).
 */
@Injectable()
export class PaymentApplicationService {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollments: EnrollmentRepository,
    private readonly activateFromPayment: ActivateEnrollmentFromPaymentUseCase,
  ) {}

  /**
   * Simulates a successful payment capture for the pending enrollment checkout.
   */
  async simulateSuccessfulPayment(input: {
    userId: string;
    courseId: bigint;
    paidAt?: Date;
  }): Promise<EnrollmentEntity> {
    await this.activateFromPayment.execute({
      userId: input.userId,
      courseId: input.courseId,
      performedBy: 'system',
      paidAt: input.paidAt,
    });
    const updated = await this.enrollments.findByUserAndCourse(input.userId, input.courseId);
    if (!updated) {
      throw new Error('Enrollment disappeared after payment activation');
    }
    return updated;
  }
}
