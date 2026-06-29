import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { CourseNotFoundException } from '../../../courses/domain/exceptions/course.exceptions';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { PrismaService } from '../../../prisma/prisma.service';
import { EnrollmentStatus } from '../../domain/enrollment-status';
import {
  AlreadyEnrolledException,
  EnrollmentIdempotencyConflictException,
} from '../../domain/exceptions/enrollment.exceptions';
import { ENROLLMENT_REPOSITORY } from '../../domain/repositories/tokens';
import { EnrollmentRepository } from '../../domain/repositories/enrollment.repository';
import { PrismaEnrollmentIdempotencyRepository } from '../../infrastructure/persistence/prisma-enrollment-command-idempotency.store';
import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';
import { CoursePort } from '../../domain/ports/course.port';

export interface EnrollInFreeCourseCommand {
  userId: string;
  courseId: bigint;
  idempotencyKey: string;
}

@Injectable()
export class EnrollInFreeCourseUseCase {
  constructor(
    @Inject(ENROLLMENT_REPOSITORY)
    private readonly enrollmentRepository: EnrollmentRepository,
    private readonly coursePort: CoursePort,
    private readonly prisma: PrismaService,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly idempotencyRepository: PrismaEnrollmentIdempotencyRepository,
  ) {}

  async execute(command: EnrollInFreeCourseCommand): Promise<EnrollmentEntity> {
    const now = new Date();
    const fingerprint = this.fingerprint(command);
    const existing = await this.idempotencyRepository.findByKey(command.idempotencyKey);
    if (existing && existing.expiresAt > now) {
      if (existing.requestFingerprint !== fingerprint) {
        throw new EnrollmentIdempotencyConflictException();
      }
      const response = existing.response as {
        id: string;
        userId: string;
        courseId: string;
        status: EnrollmentStatus;
        activatedAt: string | null;
        createdAt: string;
        updatedAt: string;
      };
      return new EnrollmentEntity({
        id: response.id,
        userId: response.userId,
        courseId: BigInt(response.courseId),
        status: response.status,
        activatedAt: response.activatedAt ? new Date(response.activatedAt) : null,
        cancelledAt: null,
        refundedAt: null,
        createdAt: new Date(response.createdAt),
        updatedAt: new Date(response.updatedAt),
      });
    }

    const courseExists = await this.coursePort.exists(command.courseId);
    if (!courseExists) {
      throw new CourseNotFoundException(command.courseId);
    }
    const isFree = await this.coursePort.isFree(command.courseId);
    if (!isFree) {
      throw new Error(`Course ${command.courseId.toString()} is not free`);
    }

    const alreadyEnrolled = await this.enrollmentRepository.exists(
      command.userId,
      command.courseId,
    );
    if (alreadyEnrolled) {
      throw new AlreadyEnrolledException(command.userId, command.courseId);
    }

    const enrollment = await this.prisma.$transaction(async (tx) => {
      const created = await tx.enrollment.create({
        data: {
          id: randomUUID(),
          userId: command.userId,
          courseId: command.courseId,
          status: EnrollmentStatus.ACTIVE,
          activatedAt: now,
        },
      });
      await tx.enrollmentAuditLog.create({
        data: {
          enrollmentId: created.id,
          userId: command.userId,
          courseId: command.courseId,
          action: 'ENROLLED_FREE',
          metadata: { courseId: command.courseId.toString(), performedBy: command.userId },
        },
      });
      await tx.courseProgressSnapshot.upsert({
        where: {
          userId_courseId: {
            userId: command.userId,
            courseId: command.courseId,
          },
        },
        create: {
          userId: command.userId,
          courseId: command.courseId,
          completedLessonCount: 0,
          lastActivityAt: now,
        },
        update: {},
      });
      await this.outboxPublisher.publish(tx, {
        id: randomUUID(),
        eventName: 'EnrollmentActivated',
        payload: {
          enrollmentId: created.id,
          userId: created.userId,
          courseId: created.courseId.toString(),
          activatedAt: now.toISOString(),
          source: 'free_enrollment',
        },
      });
      return new EnrollmentEntity({
        id: created.id,
        userId: created.userId,
        courseId: created.courseId,
        status: created.status as unknown as EnrollmentStatus,
        activatedAt: created.activatedAt,
        cancelledAt: null,
        refundedAt: null,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      });
    });

    await this.idempotencyRepository.store(
      command.idempotencyKey,
      fingerprint,
      {
        id: enrollment.id,
        userId: enrollment.userId,
        courseId: enrollment.courseId.toString(),
        status: enrollment.status,
        activatedAt: enrollment.activatedAt?.toISOString() ?? null,
        createdAt: enrollment.createdAt.toISOString(),
        updatedAt: enrollment.updatedAt.toISOString(),
      },
      new Date(now.getTime() + 24 * 60 * 60 * 1000),
    );
    return enrollment;
  }

  private fingerprint(command: EnrollInFreeCourseCommand): string {
    return createHash('sha256')
      .update(`${command.userId}:${command.courseId.toString()}`)
      .digest('hex');
  }
}
