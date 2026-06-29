import { Injectable } from '@nestjs/common';
import { OutboxStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { LessonProgressEntity } from '../../domain/entities/lesson-progress.entity';
import { LessonProgressRepository } from '../../domain/repositories/lesson-progress.repository';

@Injectable()
export class PrismaLessonProgressRepository implements LessonProgressRepository {
  constructor(private readonly prisma: PrismaService) {}

  async runInTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async findByUserAndLesson(
    userId: string,
    lessonId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<LessonProgressEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId } },
    });
    return row ? this.toEntity(row) : null;
  }

  async findByUserAndLessonForUpdate(
    userId: string,
    lessonId: bigint,
    tx: Prisma.TransactionClient,
  ): Promise<LessonProgressEntity | null> {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        user_id: string;
        lesson_id: bigint;
        watched_seconds: number;
        completed: boolean;
        last_position: number;
        completed_at: Date | null;
        created_at: Date;
        updated_at: Date;
      }>
    >(Prisma.sql`
      SELECT
        id,
        user_id,
        lesson_id,
        watched_seconds,
        completed,
        last_position,
        completed_at,
        created_at,
        updated_at
      FROM lesson_progress
      WHERE user_id = ${userId} AND lesson_id = ${lessonId}
      FOR UPDATE
    `);
    const row = rows[0];
    if (!row) return null;
    return new LessonProgressEntity({
      id: row.id,
      userId: row.user_id,
      lessonId: row.lesson_id,
      watchedSeconds: row.watched_seconds,
      completed: row.completed,
      lastPosition: row.last_position,
      completedAt: row.completed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  async save(progress: LessonProgressEntity, tx: Prisma.TransactionClient): Promise<LessonProgressEntity> {
    const events = progress.pullDomainEvents();
    const now = progress.updatedAt ?? new Date();

    let persisted: any;
    if (progress.id == null) {
      persisted = await tx.lessonProgress.create({
        data: {
          userId: progress.userId,
          lessonId: progress.lessonId,
          watchedSeconds: progress.watchedSeconds,
          completed: progress.completed,
          lastPosition: progress.lastPosition,
          completedAt: progress.completedAt,
          createdAt: progress.createdAt,
          updatedAt: now,
        },
      });
      progress.id = persisted.id;
    } else {
      persisted = await tx.lessonProgress.update({
        where: { id: progress.id },
        data: {
          watchedSeconds: progress.watchedSeconds,
          completed: progress.completed,
          lastPosition: progress.lastPosition,
          completedAt: progress.completedAt,
          updatedAt: now,
        },
      });
    }

    if (events.length) {
      await tx.outboxEvent.createMany({
        data: events.map((event: any) => ({
          id: String(event.id),
          eventName: String(event.eventName),
          payload: event as unknown as Prisma.InputJsonValue,
          status: OutboxStatus.PENDING,
          retries: 0,
        })),
        skipDuplicates: true,
      });
    }
    return this.toEntity(persisted);
  }

  private toEntity(row: any): LessonProgressEntity {
    return new LessonProgressEntity({
      id: row.id,
      userId: row.userId,
      lessonId: row.lessonId,
      watchedSeconds: row.watchedSeconds,
      completed: row.completed,
      lastPosition: row.lastPosition,
      completedAt: row.completedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}

