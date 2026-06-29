import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ActivateEnrollmentFromPaymentUseCase } from '../use-cases/activate-enrollment-from-payment.use-case';
import { CancelEnrollmentUseCase } from '../use-cases/cancel-enrollment.use-case';
import { CreatePendingEnrollmentUseCase } from '../use-cases/create-pending-enrollment.use-case';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';

/**
 * Orchestrates enrollment state changes triggered by payment events.
 * This is the single entry point for Payments module to interact with Enrollment.
 */
@Injectable()
export class EnrollmentPaymentOrchestrator {
  private readonly logger = new Logger(EnrollmentPaymentOrchestrator.name);

  constructor(
    private readonly activateFromPayment: ActivateEnrollmentFromPaymentUseCase,
    private readonly cancelEnrollment: CancelEnrollmentUseCase,
    private readonly createPendingEnrollment: CreatePendingEnrollmentUseCase,
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: EnrollmentRepository,
  ) {}

  /**
   * Handles successful payment - activates the pending enrollment
   */
  async handlePaymentSucceeded(input: {
    userId: string;
    courseId: bigint;
    paidAt: Date;
  }): Promise<void> {
    try {
      let enrollment = await this.enrollmentRepository.findByUserAndCourse(
        input.userId,
        input.courseId,
      );

      if (!enrollment) {
        const idempotencyKey = createHash('sha256')
          .update(`payment:${input.userId}:${input.courseId.toString()}`)
          .digest('hex');
        enrollment = await this.createPendingEnrollment.execute({
          userId: input.userId,
          courseId: input.courseId,
          idempotencyKey,
        });
      }

      if (enrollment.status === 'ACTIVE') {
        this.logger.warn(
          `Enrollment already active for user ${input.userId} and course ${input.courseId}`,
        );
        return;
      }

      if (enrollment.status !== 'PENDING') {
        this.logger.warn(
          `Enrollment status ${enrollment.status} not suitable for activation for user ${input.userId} and course ${input.courseId}`,
        );
        return;
      }

      await this.activateFromPayment.execute({
        userId: input.userId,
        courseId: input.courseId,
        performedBy: 'system',
        paidAt: input.paidAt,
      });

      this.logger.log(
        `Successfully activated enrollment for user ${input.userId} and course ${input.courseId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to handle payment success for user ${input.userId} and course ${input.courseId}`,
        error,
      );
      throw error;
    }
  }

  /**
   * Handles failed/refunded payment - cancels the pending enrollment
   */
  async handlePaymentFailed(input: {
    userId: string;
    courseId: bigint;
  }): Promise<void> {
    try {
      // Check if enrollment exists and is in correct state
      const enrollment = await this.enrollmentRepository.findByUserAndCourse(
        input.userId,
        input.courseId,
      );

      if (!enrollment) {
        this.logger.warn(
          `No enrollment found for user ${input.userId} and course ${input.courseId} during payment failure`,
        );
        return;
      }

      if (enrollment.status === 'CANCELLED') {
        this.logger.warn(
          `Enrollment already cancelled for user ${input.userId} and course ${input.courseId}`,
        );
        return;
      }

      if (enrollment.status !== 'PENDING') {
        this.logger.warn(
          `Enrollment status ${enrollment.status} not suitable for cancellation for user ${input.userId} and course ${input.courseId}`,
        );
        return;
      }

      await this.cancelEnrollment.execute({
        userId: input.userId,
        courseId: input.courseId,
      });

      this.logger.log(
        `Successfully cancelled enrollment for user ${input.userId} and course ${input.courseId}`,
      );
    } catch (error) {
      this.logger.error(
        `Failed to handle payment failure for user ${input.userId} and course ${input.courseId}`,
        error,
      );
      throw error;
    }
  }
}