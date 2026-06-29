import { Prisma } from '@prisma/client';
import { VideoAssetEntity } from '../entities/video-asset.entity';

export const VIDEO_ASSET_REPOSITORY = Symbol('VIDEO_ASSET_REPOSITORY');

export interface VideoAssetPage {
  items: VideoAssetEntity[];
  nextCursor: string | null;
}

export abstract class VideoAssetRepository {
  abstract runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;

  abstract create(
    asset: VideoAssetEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<VideoAssetEntity>;

  abstract findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<VideoAssetEntity | null>;

  abstract findByUploadId(uploadId: string): Promise<VideoAssetEntity | null>;

  abstract findByAssetId(assetId: string): Promise<VideoAssetEntity | null>;

  abstract findByLessonId(lessonId: bigint): Promise<VideoAssetEntity | null>;

  abstract findByInstructorAndCourse(
    instructorId: bigint,
    courseId: bigint,
    cursor: string | null,
    limit: number,
  ): Promise<VideoAssetPage>;

  abstract findTimedOutAwaitingUpload(olderThan: Date): Promise<VideoAssetEntity[]>;

  /**
   * Persist mutable fields. Optimistic CAS on the lifecycle status:
   * UPDATE ... WHERE id = ? AND status = persistedStatus; throws on a lost race.
   */
  abstract save(
    asset: VideoAssetEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<VideoAssetEntity>;
}
