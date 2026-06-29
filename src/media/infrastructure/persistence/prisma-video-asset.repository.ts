import { Injectable } from '@nestjs/common';
import {
  Prisma,
  Mp4RenditionStatus as PrismaMp4RenditionStatus,
  VideoAssetStatus as PrismaVideoAssetStatus,
  VideoProvider as PrismaVideoProvider,
} from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { VideoAssetEntity } from '../../domain/entities/video-asset.entity';
import {
  Mp4RenditionStatus,
  VideoAssetStatus,
  VideoProvider,
} from '../../domain/video-asset-status';
import {
  VideoAssetPage,
  VideoAssetRepository,
} from '../../domain/repositories/video-asset.repository';
import { VideoAssetInvalidStateTransitionException } from '../../domain/exceptions/media.exceptions';

type Row = {
  id: string;
  instructorId: bigint;
  courseId: bigint;
  lessonId: bigint | null;
  status: PrismaVideoAssetStatus;
  provider: PrismaVideoProvider;
  uploadId: string | null;
  assetId: string | null;
  playbackId: string | null;
  durationSecs: number | null;
  thumbnailUrl: string | null;
  fileSizeBytes: bigint | null;
  failureReason: string | null;
  mp4RenditionUrl: string | null;
  mp4RenditionStatus: PrismaMp4RenditionStatus | null;
  createdAt: Date;
  updatedAt: Date;
};

@Injectable()
export class PrismaVideoAssetRepository extends VideoAssetRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async create(
    asset: VideoAssetEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<VideoAssetEntity> {
    const db = tx ?? this.prisma;
    const row = await db.videoAsset.create({ data: this.toCreateData(asset) });
    return this.toEntity(row);
  }

  async findById(id: string, tx?: Prisma.TransactionClient): Promise<VideoAssetEntity | null> {
    const db = tx ?? this.prisma;
    const row = await db.videoAsset.findUnique({ where: { id } });
    return row ? this.toEntity(row) : null;
  }

  async findByUploadId(uploadId: string): Promise<VideoAssetEntity | null> {
    const row = await this.prisma.videoAsset.findUnique({ where: { uploadId } });
    return row ? this.toEntity(row) : null;
  }

  async findByAssetId(assetId: string): Promise<VideoAssetEntity | null> {
    const row = await this.prisma.videoAsset.findUnique({ where: { assetId } });
    return row ? this.toEntity(row) : null;
  }

  async findByLessonId(lessonId: bigint): Promise<VideoAssetEntity | null> {
    const row = await this.prisma.videoAsset.findUnique({ where: { lessonId } });
    return row ? this.toEntity(row) : null;
  }

  async findByInstructorAndCourse(
    instructorId: bigint,
    courseId: bigint,
    cursor: string | null,
    limit: number,
  ): Promise<VideoAssetPage> {
    const rows = await this.prisma.videoAsset.findMany({
      where: { instructorId, courseId },
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map((r) => this.toEntity(r)),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }

  async findTimedOutAwaitingUpload(olderThan: Date): Promise<VideoAssetEntity[]> {
    const rows = await this.prisma.videoAsset.findMany({
      where: {
        status: PrismaVideoAssetStatus.AWAITING_UPLOAD,
        createdAt: { lt: olderThan },
      },
      take: 100,
    });
    return rows.map((r) => this.toEntity(r));
  }

  /**
   * Optimistic CAS on the lifecycle status: the UPDATE only applies when the row
   * is still in the status we loaded. A lost race (count 0) raises a transition
   * conflict rather than silently clobbering a concurrent webhook.
   */
  async save(
    asset: VideoAssetEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<VideoAssetEntity> {
    const db = tx ?? this.prisma;
    const result = await db.videoAsset.updateMany({
      where: {
        id: asset.id,
        status: asset.persistedStatus as PrismaVideoAssetStatus,
      },
      data: {
        lessonId: asset.lessonId,
        status: asset.status as PrismaVideoAssetStatus,
        uploadId: asset.uploadId,
        assetId: asset.assetId,
        playbackId: asset.playbackId,
        durationSecs: asset.durationSecs,
        thumbnailUrl: asset.thumbnailUrl,
        fileSizeBytes: asset.fileSizeBytes,
        failureReason: asset.failureReason,
        mp4RenditionUrl: asset.mp4RenditionUrl,
        mp4RenditionStatus: asset.mp4RenditionStatus as PrismaMp4RenditionStatus | null,
        updatedAt: asset.updatedAt,
      },
    });
    if (result.count === 0) {
      throw new VideoAssetInvalidStateTransitionException(
        asset.persistedStatus,
        asset.status,
      );
    }
    const row = await db.videoAsset.findUnique({ where: { id: asset.id } });
    return this.toEntity(row!);
  }

  private toCreateData(asset: VideoAssetEntity): Prisma.VideoAssetUncheckedCreateInput {
    return {
      id: asset.id,
      instructorId: asset.instructorId,
      courseId: asset.courseId,
      lessonId: asset.lessonId,
      status: asset.status as PrismaVideoAssetStatus,
      provider: asset.provider as PrismaVideoProvider,
      uploadId: asset.uploadId,
      assetId: asset.assetId,
      playbackId: asset.playbackId,
      durationSecs: asset.durationSecs,
      thumbnailUrl: asset.thumbnailUrl,
      fileSizeBytes: asset.fileSizeBytes,
      failureReason: asset.failureReason,
      mp4RenditionUrl: asset.mp4RenditionUrl,
      mp4RenditionStatus: asset.mp4RenditionStatus as PrismaMp4RenditionStatus | null,
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
    };
  }

  private toEntity(row: Row): VideoAssetEntity {
    return new VideoAssetEntity({
      id: row.id,
      instructorId: row.instructorId,
      courseId: row.courseId,
      lessonId: row.lessonId,
      status: row.status as unknown as VideoAssetStatus,
      provider: row.provider as unknown as VideoProvider,
      uploadId: row.uploadId,
      assetId: row.assetId,
      playbackId: row.playbackId,
      durationSecs: row.durationSecs,
      thumbnailUrl: row.thumbnailUrl,
      fileSizeBytes: row.fileSizeBytes,
      failureReason: row.failureReason,
      mp4RenditionUrl: row.mp4RenditionUrl,
      mp4RenditionStatus: row.mp4RenditionStatus as Mp4RenditionStatus | null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
