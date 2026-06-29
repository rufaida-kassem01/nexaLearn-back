import { Injectable } from '@nestjs/common';
import { OutboxStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CourseRatingWritePort } from '../../domain/ports/course-rating-write.port';
import { CourseRatingUpdatedEvent } from '../../domain/events/course.events';

/**
 * Writes the denormalized rating cache on the Course row WITHOUT loading the
 * Course aggregate (no version bump, no contention with instructor edits) and
 * emits courses.rating.updated so the search index can follow. The rating
 * column is a projection, not aggregate state.
 */
@Injectable()
export class CourseRatingWriteAdapter extends CourseRatingWritePort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async applyRating(
    courseId: bigint,
    rating: { ratingAvg: number; ratingCount: number },
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    // When the caller supplies a transaction, join it so the cache row and the
    // outbox event commit atomically with the rest of the recompute. Otherwise
    // open our own transaction to keep the two writes consistent.
    if (tx) {
      await this.writeRating(tx, courseId, rating);
      return;
    }
    await this.prisma.$transaction((t) => this.writeRating(t, courseId, rating));
  }

  private async writeRating(
    tx: Prisma.TransactionClient,
    courseId: bigint,
    rating: { ratingAvg: number; ratingCount: number },
  ): Promise<void> {
    const ratingAvg = new Prisma.Decimal(rating.ratingAvg.toFixed(2));

    const updated = await tx.course.updateMany({
      where: { id: courseId, isDeleted: false },
      data: { ratingAvg },
    });
    if (updated.count === 0) return; // course gone/deleted → nothing to announce

    const event = new CourseRatingUpdatedEvent({
      courseId: courseId.toString(),
      ratingAvg: rating.ratingAvg,
      ratingCount: rating.ratingCount,
    });
    await tx.outboxEvent.create({
      data: {
        id: event.id,
        eventName: event.eventName,
        payload: {
          id: event.id,
          eventName: event.eventName,
          occurredAt: event.occurredAt.toISOString(),
          entityId: event.entityId,
          props: event.props,
        } as unknown as Prisma.InputJsonValue,
        status: OutboxStatus.PENDING,
        retries: 0,
      },
    });
  }
}
