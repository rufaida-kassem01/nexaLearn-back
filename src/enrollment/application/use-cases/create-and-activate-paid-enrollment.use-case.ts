import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { PrismaService } from '../../../prisma/prisma.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';
import { EnrollmentStatus } from '../../domain/enrollment-status';
import { InvalidEnrollmentTransitionException } from '../../domain/exceptions/enrollment.exceptions';

@Injectable()
export class CreateAndActivatePaidEnrollmentUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outboxPublisher: OutboxPublisher,
  ) {}

  async execute(input: {
    eventId: string;
    userId: string;
    courseId: bigint;
    paidAt: Date;
    performedBy?: string;
  }): Promise<EnrollmentEntity | null> {
    const performedBy = input.performedBy ?? 'system';

    return this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: input.eventId,
        handlerName: CreateAndActivatePaidEnrollmentUseCase.name,
      });
      if (!ok) return null;

      const existing = await tx.enrollment.findUnique({
        where: {
          userId_courseId: {
            userId: input.userId,
            courseId: input.courseId,
          },
        },
      });

      if (existing?.status === EnrollmentStatus.ACTIVE) {
        return new EnrollmentEntity({
          id: existing.id,
          userId: existing.userId,
          courseId: existing.courseId,
          status: existing.status as unknown as EnrollmentStatus,
          activatedAt: existing.activatedAt,
          cancelledAt: null,
          refundedAt: null,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        });
      }

      if (existing && existing.status !== EnrollmentStatus.PENDING) {
        throw new InvalidEnrollmentTransitionException(
          existing.id,
          existing.status,
          EnrollmentStatus.ACTIVE,
        );
      }

      const now = new Date();
      let row;
      if (existing) {
        row = await tx.enrollment.update({
          where: { id: existing.id },
          data: {
            status: EnrollmentStatus.ACTIVE,
            activatedAt: input.paidAt,
          },
        });
      } else {
        const created = await tx.enrollment.create({
          data: {
            id: randomUUID(),
            userId: input.userId,
            courseId: input.courseId,
            status: EnrollmentStatus.PENDING,
          },
        });
        row = await tx.enrollment.update({
          where: { id: created.id },
          data: {
            status: EnrollmentStatus.ACTIVE,
            activatedAt: input.paidAt,
          },
        });
      }

      await tx.enrollmentAuditLog.create({
        data: {
          enrollmentId: row.id,
          userId: row.userId,
          courseId: row.courseId,
          action: existing ? 'ACTIVATED' : 'ENROLLED_PAID',
          metadata: {
            reason: 'payment_succeeded',
            performedBy,
            paidAt: input.paidAt.toISOString(),
          },
        },
      });

      await tx.courseProgressSnapshot.upsert({
        where: {
          userId_courseId: {
            userId: row.userId,
            courseId: row.courseId,
          },
        },
        create: {
          userId: row.userId,
          courseId: row.courseId,
          completedLessonCount: 0,
          lastActivityAt: now,
        },
        update: {},
      });

      await this.outboxPublisher.publish(tx, {
        id: randomUUID(),
        eventName: 'EnrollmentActivated',
        payload: {
          enrollmentId: row.id,
          userId: row.userId,
          courseId: row.courseId.toString(),
          activatedAt: row.activatedAt?.toISOString(),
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
  }
}
