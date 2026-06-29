import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { EnrollmentEventBus } from '../../application/ports/enrollment-event-bus.port';
import type { EnrollmentDomainEvent } from '../../domain/events/enrollment-domain-event';

@Injectable()
export class EnrollmentAuditLogProjector implements OnModuleInit {
  constructor(
    private readonly bus: EnrollmentEventBus,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.bus.register('enrollment.created', (e) => this.onEvent(e));
    this.bus.register('enrollment.activated', (e) => this.onEvent(e));
    this.bus.register('enrollment.cancelled', (e) => this.onEvent(e));
    this.bus.register('enrollment.refunded', (e) => this.onEvent(e));
  }

  private async onEvent(event: EnrollmentDomainEvent): Promise<void> {
    const { userId, courseId, enrollmentId } = this.payloadFrom(event as any);
    await this.prisma.enrollmentAuditLog.create({
      data: {
        userId,
        courseId,
        enrollmentId,
        action: event.eventName,
        metadata: { eventId: event.id, occurredAt: event.occurredAt.toISOString() },
      },
    });
  }

  private payloadFrom(event: EnrollmentDomainEvent & { payload?: any }): {
    userId: string;
    courseId: bigint;
    enrollmentId: string;
  } {
    const payload = event.payload as
      | { userId: string; courseId: string | bigint; enrollmentId: string }
      | undefined;
    if (!payload) throw new Error(`Unhandled enrollment audit event: ${event.eventName}`);
    return {
      userId: payload.userId,
      courseId:
        typeof payload.courseId === 'bigint'
          ? payload.courseId
          : BigInt(payload.courseId),
      enrollmentId: payload.enrollmentId,
    };
  }
}
