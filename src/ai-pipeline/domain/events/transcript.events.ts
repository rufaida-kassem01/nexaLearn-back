import { randomUUID } from 'node:crypto';

/**
 * Emitted by {@link HandleGenerationCallbackUseCase} after a {@link Transcript}
 * is upserted, so the Courses context can project the transcript text onto
 * `Lesson.transcript` WITHOUT the AI-pipeline module writing the Courses-owned
 * `lessons` table directly (bounded-context boundary, hard constraint).
 *
 * Mirrors the per-context event style used elsewhere (e.g. media/courses):
 * the whole instance is handed to OutboxPublisher, which serializes `props`
 * into the outbox payload. `id` becomes the OutboxEvent row id (and thus the
 * exactly-once dedup key), `entityId` carries the lessonId for routing.
 */
export class AiTranscriptReadyEvent {
  readonly id: string;
  readonly occurredAt: Date;
  readonly eventName = 'ai.transcript.ready';
  readonly entityId: string;

  constructor(
    public readonly props: {
      lessonId: string;
      language: string;
      fullText: string;
    },
  ) {
    this.id = randomUUID();
    this.occurredAt = new Date();
    this.entityId = props.lessonId;
  }
}
