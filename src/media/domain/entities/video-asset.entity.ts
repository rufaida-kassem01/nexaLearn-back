import { randomUUID } from 'node:crypto';
import { Mp4RenditionStatus, VideoAssetStatus, VideoProvider } from '../video-asset-status';
import { VideoAssetInvalidStateTransitionException } from '../exceptions/media.exceptions';

export interface VideoAssetProps {
  id: string;
  instructorId: bigint;
  courseId: bigint;
  lessonId: bigint | null;
  status: VideoAssetStatus;
  provider: VideoProvider;
  uploadId: string | null;
  assetId: string | null;
  playbackId: string | null;
  durationSecs: number | null;
  thumbnailUrl: string | null;
  fileSizeBytes: bigint | null;
  failureReason: string | null;
  mp4RenditionUrl: string | null;
  mp4RenditionStatus: Mp4RenditionStatus | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateVideoAssetInput {
  instructorId: bigint;
  courseId: bigint;
  lessonId?: bigint | null;
  provider?: VideoProvider;
  now?: Date;
}

/**
 * VideoAsset aggregate. Pure domain — no NestJS, no Prisma. State transitions are
 * guarded; each method updates `updatedAt`. `persistedStatus` snapshots the status
 * as loaded from the store so the repository can apply an optimistic compare-and-set
 * (UPDATE ... WHERE status = persistedStatus).
 */
export class VideoAssetEntity {
  readonly id: string;
  readonly instructorId: bigint;
  readonly courseId: bigint;
  lessonId: bigint | null;
  status: VideoAssetStatus;
  readonly provider: VideoProvider;
  uploadId: string | null;
  assetId: string | null;
  playbackId: string | null;
  durationSecs: number | null;
  thumbnailUrl: string | null;
  fileSizeBytes: bigint | null;
  failureReason: string | null;
  mp4RenditionUrl: string | null;
  mp4RenditionStatus: Mp4RenditionStatus | null;
  readonly createdAt: Date;
  updatedAt: Date;

  /** Status as last loaded from persistence; used for optimistic CAS on save. */
  readonly persistedStatus: VideoAssetStatus;

  constructor(props: VideoAssetProps) {
    this.id = props.id;
    this.instructorId = props.instructorId;
    this.courseId = props.courseId;
    this.lessonId = props.lessonId;
    this.status = props.status;
    this.provider = props.provider;
    this.uploadId = props.uploadId;
    this.assetId = props.assetId;
    this.playbackId = props.playbackId;
    this.durationSecs = props.durationSecs;
    this.thumbnailUrl = props.thumbnailUrl;
    this.fileSizeBytes = props.fileSizeBytes;
    this.failureReason = props.failureReason;
    this.mp4RenditionUrl = props.mp4RenditionUrl;
    this.mp4RenditionStatus = props.mp4RenditionStatus;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
    this.persistedStatus = props.status;
  }

  static create(input: CreateVideoAssetInput): VideoAssetEntity {
    const now = input.now ?? new Date();
    return new VideoAssetEntity({
      id: randomUUID(),
      instructorId: input.instructorId,
      courseId: input.courseId,
      lessonId: input.lessonId ?? null,
      status: VideoAssetStatus.AWAITING_UPLOAD,
      provider: input.provider ?? VideoProvider.mux,
      uploadId: null,
      assetId: null,
      playbackId: null,
      durationSecs: null,
      thumbnailUrl: null,
      fileSizeBytes: null,
      failureReason: null,
      mp4RenditionUrl: null,
      mp4RenditionStatus: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  /** Attach the provider's direct-upload id once the upload has been created. */
  assignUploadId(uploadId: string, now: Date = new Date()): void {
    this.uploadId = uploadId;
    this.updatedAt = now;
  }

  markUploaded(now: Date = new Date()): void {
    if (this.status === VideoAssetStatus.UPLOADED) return; // idempotent re-delivery
    this.assertFrom([VideoAssetStatus.AWAITING_UPLOAD], VideoAssetStatus.UPLOADED);
    this.status = VideoAssetStatus.UPLOADED;
    this.updatedAt = now;
  }

  markTranscoding(assetId: string, now: Date = new Date()): void {
    if (this.status === VideoAssetStatus.TRANSCODING) {
      this.assetId = this.assetId ?? assetId; // idempotent
      return;
    }
    this.assertFrom(
      [VideoAssetStatus.UPLOADED, VideoAssetStatus.AWAITING_UPLOAD],
      VideoAssetStatus.TRANSCODING,
    );
    this.assetId = assetId;
    this.status = VideoAssetStatus.TRANSCODING;
    this.updatedAt = now;
  }

  markReady(
    playbackId: string,
    durationSecs: number | null,
    thumbnailUrl: string | null,
    now: Date = new Date(),
  ): void {
    if (this.status === VideoAssetStatus.READY) return; // idempotent
    this.assertFrom([VideoAssetStatus.TRANSCODING], VideoAssetStatus.READY);
    this.playbackId = playbackId;
    this.durationSecs = durationSecs;
    this.thumbnailUrl = thumbnailUrl;
    this.status = VideoAssetStatus.READY;
    this.updatedAt = now;
  }

  markFailed(reason: string, now: Date = new Date()): void {
    if (this.status === VideoAssetStatus.FAILED) return; // idempotent
    if (this.status === VideoAssetStatus.READY) {
      throw new VideoAssetInvalidStateTransitionException(
        this.status,
        VideoAssetStatus.FAILED,
      );
    }
    this.failureReason = reason;
    this.status = VideoAssetStatus.FAILED;
    this.updatedAt = now;
  }

  /** Link this asset to a lesson (assignment is orthogonal to the lifecycle). */
  assignToLesson(lessonId: bigint, now: Date = new Date()): void {
    this.lessonId = lessonId;
    this.updatedAt = now;
  }

  /** Release this asset from its lesson (e.g. when replaced by another asset). */
  releaseFromLesson(now: Date = new Date()): void {
    this.lessonId = null;
    this.updatedAt = now;
  }

  /** Record the MP4 static-rendition URL (derived from the playback ID). */
  assignMp4Rendition(
    url: string,
    status: Mp4RenditionStatus,
    now: Date = new Date(),
  ): void {
    this.mp4RenditionUrl = url;
    this.mp4RenditionStatus = status;
    this.updatedAt = now;
  }

  isReadyForPlayback(): boolean {
    return this.status === VideoAssetStatus.READY && this.playbackId != null;
  }

  private assertFrom(allowed: VideoAssetStatus[], to: VideoAssetStatus): void {
    if (!allowed.includes(this.status)) {
      throw new VideoAssetInvalidStateTransitionException(this.status, to);
    }
  }
}
