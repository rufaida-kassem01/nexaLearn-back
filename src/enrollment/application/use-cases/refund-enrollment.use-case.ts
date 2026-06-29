import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { PrismaService } from '../../../prisma/prisma.service';
import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';
import { EnrollmentStatus } from '../../domain/enrollment-status';
import {
  EnrollmentNotFoundException,
  InvalidEnrollmentTransitionException,
} from '../../domain/exceptions/enrollment.exceptions';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';
import { RefundPolicyService } from '../services/refund-policy.service';

@Injectable()
export class RefundEnrollmentUseCase {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly prisma: PrismaService,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly refundPolicyService: RefundPolicyService,
  ) {}

  async execute(input: {
    enrollmentId?: string;
    userId?: string;
    courseId?: bigint;
    performedBy?: string;
  }): Promise<EnrollmentEntity> {
    const performedBy = input.performedBy ?? input.userId ?? 'system';
    const enrollment = input.enrollmentId
      ? await this.enrollmentRepository.findById(input.enrollmentId)
      : await this.enrollmentRepository.findByUserAndCourse(
          input.userId as string,
          input.courseId as bigint,
        );
    if (!enrollment) {
      throw new EnrollmentNotFoundException({ enrollmentId: input.enrollmentId });
    }
    if (!enrollment.canRefund()) {
      throw new InvalidEnrollmentTransitionException(
        enrollment.id,
        enrollment.status,
        EnrollmentStatus.REFUNDED,
      );
    }
    await this.refundPolicyService.assertRefundAllowed(enrollment);
    const refunded = enrollment.refund();

    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.enrollment.update({
        where: { id: refunded.id },
        data: {
          status: refunded.status,
          activatedAt: refunded.activatedAt,
          refundedAt: refunded.refundedAt,
        },
      });
      await tx.enrollmentAuditLog.create({
        data: {
          enrollmentId: refunded.id,
          userId: refunded.userId,
          courseId: refunded.courseId,
          action: 'REFUNDED',
          metadata: { performedBy },
        },
      });
      await this.outboxPublisher.publish(tx, {
        id: randomUUID(),
        eventName: 'EnrollmentRefunded',
        payload: {
          enrollmentId: refunded.id,
          userId: refunded.userId,
          courseId: refunded.courseId.toString(),
          refundedAt: refunded.refundedAt?.toISOString(),
        },
      });
      return new EnrollmentEntity({
        id: row.id,
        userId: row.userId,
        courseId: row.courseId,
        status: row.status as unknown as EnrollmentStatus,
        activatedAt: row.activatedAt,
        cancelledAt: null,
        refundedAt: refunded.refundedAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
    });
    return saved;
  }
}
