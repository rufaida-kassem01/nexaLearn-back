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
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { EnrollmentResponseDto } from '../dtos/enrollment-response.dto';

export interface ActivateEnrollmentCommand {
  enrollmentId: string;
  performedBy: string;
}

@Injectable()
export class ActivateEnrollmentUseCase {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly prisma: PrismaService,
    private readonly outboxPublisher: OutboxPublisher,
  ) {}

  async execute(command: ActivateEnrollmentCommand): Promise<EnrollmentResponseDto> {
    const enrollment = await this.enrollmentRepository.findById(command.enrollmentId);
    if (!enrollment) {
      throw new EnrollmentNotFoundException({ enrollmentId: command.enrollmentId });
    }
    if (!enrollment.canActivate()) {
      throw new InvalidEnrollmentTransitionException(
        enrollment.id,
        enrollment.status,
        EnrollmentStatus.ACTIVE,
      );
    }
    const activated = enrollment.activate();

    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.enrollment.update({
        where: { id: activated.id },
        data: {
          status: activated.status,
          activatedAt: activated.activatedAt,
        },
      });
      await tx.enrollmentAuditLog.create({
        data: {
          enrollmentId: activated.id,
          userId: activated.userId,
          courseId: activated.courseId,
          action: 'ACTIVATED',
          metadata: {
            reason: 'payment_succeeded',
            performedBy: command.performedBy,
          },
        },
      });
      await tx.courseProgressSnapshot.upsert({
        where: { userId_courseId: { userId: activated.userId, courseId: activated.courseId } },
        create: {
          userId: activated.userId,
          courseId: activated.courseId,
          completedLessonCount: 0,
          lastActivityAt: new Date(),
        },
        update: {},
      });
      await this.outboxPublisher.publish(tx, {
        id: randomUUID(),
        eventName: 'EnrollmentActivated',
        payload: {
          enrollmentId: activated.id,
          userId: activated.userId,
          courseId: activated.courseId.toString(),
          activatedAt: activated.activatedAt?.toISOString(),
          source: 'payment',
        },
      });
      return new EnrollmentEntity({
        id: row.id,
        userId: row.userId,
        courseId: row.courseId,
        status: row.status as unknown as EnrollmentStatus,
        activatedAt: row.activatedAt,
        cancelledAt: null,
        refundedAt: null,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
    });

    return EnrollmentResponseDto.fromEntity(saved);
  }
}
