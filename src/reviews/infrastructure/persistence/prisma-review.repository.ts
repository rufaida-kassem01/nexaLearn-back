import { Injectable } from '@nestjs/common';
import { OutboxStatus, Prisma, ReviewStatus as PrismaReviewStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { ReviewEntity } from '../../domain/entities/review.entity';
import { ReviewStatus } from '../../domain/review-status';
import {
  ReviewListResult,
  ReviewRepository,
} from '../../domain/repositories/review.repository';

type ReviewRow = {
  id: string;
  user_id: string;
  course_id: bigint;
  rating: number;
  title: string | null;
  body: string | null;
  status: PrismaReviewStatus;
  is_deleted: boolean;
  edited_at: Date | null;
  version: number;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class PrismaReviewRepository implements ReviewRepository {
  constructor(private readonly prisma: PrismaService) {}

  async runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async findByUserAndCourse(
    userId: string,
    courseId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<ReviewEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.review.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    return row ? this.toEntity(row) : null;
  }

  async findByUserAndCourseForUpdate(
    userId: string,
    courseId: bigint,
    tx: Prisma.TransactionClient,
  ): Promise<ReviewEntity | null> {
    const rows = await tx.$queryRaw<ReviewRow[]>(Prisma.sql`
      SELECT id, user_id, course_id, rating, title, body, status,
             is_deleted, edited_at, version, created_at, updated_at
      FROM reviews
      WHERE user_id = ${userId} AND course_id = ${courseId}
      FOR UPDATE
    `);
    const row = rows[0];
    return row ? this.rawToEntity(row) : null;
  }

  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<ReviewEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.review.findUnique({ where: { id } });
    return row ? this.toEntity(row) : null;
  }

  async findByIdForUpdate(
    id: string,
    tx: Prisma.TransactionClient,
  ): Promise<ReviewEntity | null> {
    const rows = await tx.$queryRaw<ReviewRow[]>(Prisma.sql`
      SELECT id, user_id, course_id, rating, title, body, status,
             is_deleted, edited_at, version, created_at, updated_at
      FROM reviews
      WHERE id = ${id}
      FOR UPDATE
    `);
    const row = rows[0];
    return row ? this.rawToEntity(row) : null;
  }

  async listByCourse(
    courseId: bigint,
    pagination: { skip: number; take: number },
  ): Promise<ReviewListResult> {
    const where: Prisma.ReviewWhereInput = {
      courseId,
      isDeleted: false,
      status: { not: PrismaReviewStatus.HIDDEN },
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.take,
      }),
      this.prisma.review.count({ where }),
    ]);
    return { items: rows.map((r) => this.toEntity(r)), total };
  }

  async save(
    review: ReviewEntity,
    tx: Prisma.TransactionClient,
  ): Promise<ReviewEntity> {
    const now = review.updatedAt ?? new Date();

    if (review.id == null) {
      const created = await tx.review.create({
        data: {
          userId: review.userId,
          courseId: review.courseId,
          rating: review.rating,
          title: review.title,
          body: review.body,
          status: review.status as PrismaReviewStatus,
          isDeleted: review.isDeleted,
          editedAt: review.editedAt,
          createdAt: review.createdAt,
          updatedAt: now,
        },
      });
      review.id = created.id;
    } else {
      await tx.review.update({
        where: { id: review.id },
        data: {
          rating: review.rating,
          title: review.title,
          body: review.body,
          status: review.status as PrismaReviewStatus,
          isDeleted: review.isDeleted,
          editedAt: review.editedAt,
          version: { increment: 1 },
          updatedAt: now,
        },
      });
    }

    await this.publishEvents(review, tx);

    const row = await tx.review.findUnique({ where: { id: review.id! } });
    return this.toEntity(row!);
  }

  private async publishEvents(
    review: ReviewEntity,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const events = review.pullDomainEvents();
    if (events.length === 0) return;

    // Backfill the review id into events created before persistence.
    const reviewId = review.id!;
    await tx.outboxEvent.createMany({
      data: events.map((event) => {
        const props = { ...(event as any).props, reviewId };
        return {
          id: String(event.id),
          eventName: String(event.eventName),
          payload: {
            id: event.id,
            eventName: event.eventName,
            occurredAt: event.occurredAt.toISOString(),
            entityId: reviewId,
            props,
          } as unknown as Prisma.InputJsonValue,
          status: OutboxStatus.PENDING,
          retries: 0,
        };
      }),
      skipDuplicates: true,
    });
  }

  private toEntity(row: {
    id: string;
    userId: string;
    courseId: bigint;
    rating: number;
    title: string | null;
    body: string | null;
    status: PrismaReviewStatus;
    isDeleted: boolean;
    editedAt: Date | null;
    version: number;
    createdAt: Date;
    updatedAt: Date;
  }): ReviewEntity {
    return new ReviewEntity({
      id: row.id,
      userId: row.userId,
      courseId: row.courseId,
      rating: row.rating,
      title: row.title,
      body: row.body,
      status: row.status as unknown as ReviewStatus,
      isDeleted: row.isDeleted,
      editedAt: row.editedAt,
      version: row.version,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  private rawToEntity(row: ReviewRow): ReviewEntity {
    return new ReviewEntity({
      id: row.id,
      userId: row.user_id,
      courseId: row.course_id,
      rating: row.rating,
      title: row.title,
      body: row.body,
      status: row.status as unknown as ReviewStatus,
      isDeleted: row.is_deleted,
      editedAt: row.edited_at,
      version: row.version,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }
}
