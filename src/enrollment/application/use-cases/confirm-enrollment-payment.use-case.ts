import { Injectable } from '@nestjs/common';
import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';
import { PaymentApplicationService } from '../services/payment.application.service';

@Injectable()
export class ConfirmEnrollmentPaymentUseCase {
  constructor(private readonly payments: PaymentApplicationService) {}

  async execute(input: {
    userId: string;
    courseId: bigint;
    paidAt?: Date;
  }): Promise<EnrollmentEntity> {
    return this.payments.simulateSuccessfulPayment({
      userId: input.userId,
      courseId: input.courseId,
      paidAt: input.paidAt,
    });
  }
}
