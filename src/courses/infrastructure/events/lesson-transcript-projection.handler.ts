import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  DomainEvent,
  InProcessDomainEventDispatcher,
} from '../../../events/in-process-domain-event-dispatcher';
import { PrismaService } from '../../../prisma/prisma.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';

/**
 * Courses-context projection: writes the AI transcript text onto
 * `Lesson.transcript` when the AI pipeline callback reports a transcript.
 *
 * The write lives HERE — the context that owns the `lessons` table — and is
 * driven by the decoupled `ai.transcript.ready` outbox event. The AI-pipeline
 * module emits that event but never touches a Courses-owned table directly
 * (bounded-context boundary, hard constraint #1). Idempotent via the projection
 * ledger and tolerant of a missing lesson (`updateMany`), mirroring
 * {@link CourseSearchIndexHandler}.
 */
@Injectable()
export class LessonTranscriptProjectionHandler implements OnModuleInit {
  private readonly logger = new Logger(LessonTranscriptProjectionHandler.name);

  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('ai.transcript.ready', (event) =>
      this.onTranscriptReady(event),
    );
  }

  private async onTranscriptReady(event: DomainEvent): Promise<void> {
    const source = event as unknown as {
      props?: { lessonId?: string | bigint; fullText?: string };
    };
    const lessonIdRaw = source.props?.lessonId;
    const fullText = source.props?.fullText;
    if (lessonIdRaw == null || typeof fullText !== 'string') return;

    let lessonId: bigint;
    try {
      lessonId = BigInt(lessonIdRaw);
    } catch {
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'LessonTranscriptProjectionHandler.onTranscriptReady',
      });
      if (!ok) return;

      await tx.lesson.updateMany({
        where: { id: lessonId },
        data: { transcript: fullText },
      });
    });

    this.logger.log(
      `Lesson ${lessonId} transcript projected (${fullText.length} chars)`,
    );
  }
}
