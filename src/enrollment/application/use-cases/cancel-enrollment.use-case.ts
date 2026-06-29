import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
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

@Injectable()
export class CancelEnrollmentUseCase {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly prisma: PrismaService,
    private readonly outboxPublisher: OutboxPublisher,
  ) {}

  async execute(input: {
    enrollmentId?: string;
    userId: string;
    courseId?: bigint;
    reason?: string;
  }): Promise<EnrollmentEntity> {
    const enrollment = input.enrollmentId
      ? await this.enrollmentRepository.findById(input.enrollmentId)
      : await this.enrollmentRepository.findByUserAndCourse(
          input.userId,
          input.courseId as bigint,
        );
    if (!enrollment) {
      throw new EnrollmentNotFoundException({ enrollmentId: input.enrollmentId });
    }
    if (enrollment.userId !== input.userId) {
      throw new ForbiddenException('Only the enrollment owner can cancel enrollment');
    }
    if (!enrollment.canCancel()) {
      throw new InvalidEnrollmentTransitionException(
        enrollment.id,
        enrollment.status,
        EnrollmentStatus.CANCELLED,
      );
    }
    const cancelled = enrollment.cancel();

    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.enrollment.update({
        where: { id: cancelled.id },
        data: {
          status: cancelled.status,
          activatedAt: cancelled.activatedAt,
          cancelledAt: cancelled.cancelledAt,
        },
      });
      await tx.enrollmentAuditLog.create({
        data: {
          enrollmentId: cancelled.id,
          userId: cancelled.userId,
          courseId: cancelled.courseId,
          action: 'CANCELLED',
          metadata: { reason: input.reason ?? null, performedBy: input.userId },
        },
      });
      await this.outboxPublisher.publish(tx, {
        id: randomUUID(),
        eventName: 'EnrollmentCancelled',
        payload: {
          enrollmentId: cancelled.id,
          userId: cancelled.userId,
          courseId: cancelled.courseId.toString(),
          cancelledAt: cancelled.cancelledAt?.toISOString(),
        },
      });
      return new EnrollmentEntity({
        id: row.id,
        userId: row.userId,
        courseId: row.courseId,
        status: row.status as unknown as EnrollmentStatus,
        activatedAt: row.activatedAt,
        cancelledAt: cancelled.cancelledAt,
        refundedAt: null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
    });
    return saved;
  }
}
