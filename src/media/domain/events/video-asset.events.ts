import { randomUUID } from 'node:crypto';

type BaseEventProps = {
  entityId?: string;
};

/**
 * Local base event for the Media context (mirrors the per-context pattern used
 * by certificate/progress/review events). The whole instance is handed to
 * OutboxPublisher, which serializes `props` into the outbox payload.
 */
abstract class BaseMediaEvent {
  id: string;
  occurredAt: Date;
  abstract eventName: string;
  entityId?: string;

  protected constructor(props: BaseEventProps) {
    this.id = randomUUID();
    this.occurredAt = new Date();
    this.entityId = props.entityId;
  }
}

export class VideoAssetUploadInitiatedEvent extends BaseMediaEvent {
  eventName = 'media.video.upload_initiated';

  constructor(
    public readonly props: {
      assetId: string;
      instructorId: string;
      courseId: string;
      lessonId: string | null;
    },
  ) {
    super({ entityId: props.assetId });
  }
}

export class VideoAssetReadyEvent extends BaseMediaEvent {
  eventName = 'media.video.ready';

  constructor(
    public readonly props: {
      assetId: string;
      lessonId: string | null;
      courseId: string;
      instructorId: string;
      durationSecs: number | null;
      playbackId: string;
    },
  ) {
    super({ entityId: props.assetId });
  }
}

export class VideoAssetFailedEvent extends BaseMediaEvent {
  eventName = 'media.video.failed';

  constructor(
    public readonly props: {
      assetId: string;
      courseId: string;
      instructorId: string;
      reason: string;
    },
  ) {
    super({ entityId: props.assetId });
  }
}

export class VideoAssetAssignedToLessonEvent extends BaseMediaEvent {
  eventName = 'media.video.assigned_to_lesson';

  constructor(
    public readonly props: {
      assetId: string;
      lessonId: string;
      courseId: string;
      instructorId: string;
      replacedAssetId: string | null;
    },
  ) {
    super({ entityId: props.assetId });
  }
}
