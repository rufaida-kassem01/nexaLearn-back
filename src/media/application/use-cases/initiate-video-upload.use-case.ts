import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { CourseRepository } from '../../../courses/domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../../courses/domain/repositories/tokens';
import {
  VIDEO_ASSET_REPOSITORY,
  VideoAssetRepository,
} from '../../domain/repositories/video-asset.repository';
import { VIDEO_PROVIDER, VideoProviderPort } from '../ports/video-provider.port';
import { VideoAssetEntity } from '../../domain/entities/video-asset.entity';
import { VideoAssetUploadNotAllowedException } from '../../domain/exceptions/media.exceptions';
import { VideoAssetUploadInitiatedEvent } from '../../domain/events/video-asset.events';
import { toOutboxEvent } from '../media-event.util';

const UPLOAD_TIMEOUT_SECONDS = 7200; // 2h — Mux upload URL validity

export interface InitiateVideoUploadResult {
  assetId: string;
  uploadUrl: string;
  expiresAt: string;
}

@Injectable()
export class InitiateVideoUploadUseCase {
  constructor(
    @Inject(VIDEO_ASSET_REPOSITORY)
    private readonly videoAssets: VideoAssetRepository,
    @Inject(COURSE_REPOSITORY)
    private readonly courses: CourseRepository,
    @Inject(VIDEO_PROVIDER)
    private readonly provider: VideoProviderPort,
    private readonly outbox: OutboxPublisher,
    private readonly config: ConfigService,
  ) {}

  async execute(input: {
    instructorId: bigint;
    courseId: bigint;
    lessonId?: bigint | null;
    fileName: string;
  }): Promise<InitiateVideoUploadResult> {
    // 1) If targeting a lesson, block when a non-FAILED asset already occupies it.
    if (input.lessonId != null) {
      const existing = await this.videoAssets.findByLessonId(input.lessonId);
      if (existing && existing.status !== 'FAILED') {
        throw new VideoAssetUploadNotAllowedException(input.lessonId);
      }
    }

    // 2) Validate the instructor owns the course.
    const course = await this.courses.findById(input.courseId);
    if (!course) throw new NotFoundException('Course not found.');
    if (course.instructorId !== input.instructorId) {
      throw new ForbiddenException('You do not own this course.');
    }

    // 3) Build the aggregate.
    const asset = VideoAssetEntity.create({
      instructorId: input.instructorId,
      courseId: input.courseId,
      lessonId: input.lessonId ?? null,
    });

    // 4) Ask the provider for a one-time direct upload (after row will be saved).
    const appUrl = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    const { uploadId, uploadUrl } = await this.provider.createDirectUpload({
      corsOrigin: appUrl,
      timeoutSeconds: UPLOAD_TIMEOUT_SECONDS,
    });

    // 5) + 6) Persist the asset (with uploadId) and 7) publish the event atomically.
    asset.assignUploadId(uploadId);
    await this.videoAssets.runInTransaction(async (tx) => {
      await this.videoAssets.create(asset, tx);
      await this.outbox.publish(
        tx,
        toOutboxEvent(
          new VideoAssetUploadInitiatedEvent({
            assetId: asset.id,
            instructorId: asset.instructorId.toString(),
            courseId: asset.courseId.toString(),
            lessonId: asset.lessonId?.toString() ?? null,
          }),
        ),
      );
    });

    // 8) Return the capability to the browser.
    const expiresAt = new Date(Date.now() + UPLOAD_TIMEOUT_SECONDS * 1000).toISOString();
    return { assetId: asset.id, uploadUrl, expiresAt };
  }
}
