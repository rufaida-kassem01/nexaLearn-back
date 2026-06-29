import { VideoAssetStatus } from '../video-asset-status';

/** Thrown when a video asset cannot be found by id/uploadId/assetId/lessonId. */
export class VideoAssetNotFoundException extends Error {
  constructor(identifier: string) {
    super(`Video asset not found: ${identifier}`);
    this.name = 'VideoAssetNotFoundException';
  }
}

/** Thrown when a state-machine transition is attempted from an illegal state. */
export class VideoAssetInvalidStateTransitionException extends Error {
  constructor(from: VideoAssetStatus, to: VideoAssetStatus | string) {
    super(`Invalid video asset transition: ${from} → ${to}`);
    this.name = 'VideoAssetInvalidStateTransitionException';
  }
}

/** Thrown when a lesson already has an active (non-FAILED) video asset. */
export class VideoAssetUploadNotAllowedException extends Error {
  constructor(lessonId: bigint) {
    super(`Lesson ${lessonId.toString()} already has an active video asset.`);
    this.name = 'VideoAssetUploadNotAllowedException';
  }
}
