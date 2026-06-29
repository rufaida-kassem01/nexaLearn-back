import { randomUUID } from 'node:crypto';

export class AiGenerationRequestedEvent {
  readonly id: string;
  readonly occurredAt: Date;
  readonly eventName = 'media.ai.generation_requested';

  constructor(
    public readonly props: {
      jobId: string;
      lessonId: string;
      videoAssetId: string;
      muxMp4Url: string;
      courseId: string;
      instructorId: string;
    },
  ) {
    this.id = randomUUID();
    this.occurredAt = new Date();
  }
}
