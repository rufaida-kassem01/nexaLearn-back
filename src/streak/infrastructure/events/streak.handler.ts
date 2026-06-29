import { Injectable, OnModuleInit } from '@nestjs/common';
import { InProcessDomainEventDispatcher, DomainEvent } from '../../../events/in-process-domain-event-dispatcher';
import { PrismaService } from '../../../prisma/prisma.service';
import { computeNextStreak } from '../../application/streak.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';

@Injectable()
export class StreakHandler implements OnModuleInit {
  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('progress.lesson.completed', (e) => this.onLessonCompleted(e));
  }

  private async onLessonCompleted(event: DomainEvent): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'StreakHandler.onLessonCompleted',
      });
      if (!ok) return;

      const { userId } = (event as any).props as { userId: string };
      const existing = await tx.userStreak.findUnique({ where: { userId } });

      const next = computeNextStreak({
        current: {
          currentStreak: existing?.currentStreak ?? 0,
          lastActiveAt: existing?.lastActiveAt ?? null,
        },
        activityDate: new Date(),
      });

      await tx.userStreak.upsert({
        where: { userId },
        create: {
          userId,
          currentStreak: next.currentStreak,
          lastActiveAt: next.lastActiveAt,
        },
        update: {
          currentStreak: next.currentStreak,
          lastActiveAt: next.lastActiveAt,
        },
      });
    });
  }
}

