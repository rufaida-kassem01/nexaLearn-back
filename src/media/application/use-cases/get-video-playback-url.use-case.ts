import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CourseRepository } from '../../../courses/domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../../courses/domain/repositories/tokens';
import { AccessContextBuilder } from '../../../courses/application/services/access-context.builder';
import { CourseAccessService } from '../../../courses/application/services/course-access.service';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import {
  VIDEO_ASSET_REPOSITORY,
  VideoAssetRepository,
} from '../../domain/repositories/video-asset.repository';
import { VIDEO_PROVIDER, VideoProviderPort } from '../ports/video-provider.port';
import { VideoAssetInvalidStateTransitionException } from '../../domain/exceptions/media.exceptions';
import { VideoAssetStatus } from '../../domain/video-asset-status';

const DEFAULT_TTL_SECONDS = 14400; // 4h

export interface VideoPlaybackResult {
  playbackUrl: string | null;
  legacyContentUrl: string | null;
  thumbnailUrl: string | null;
  durationSecs: number | null;
  expiresAt: string | null;
}

@Injectable()
export class GetVideoPlaybackUrlUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courses: CourseRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
    private readonly accessContext: AccessContextBuilder,
    private readonly access: CourseAccessService,
    @Inject(VIDEO_ASSET_REPOSITORY)
    private readonly videoAssets: VideoAssetRepository,
    @Inject(VIDEO_PROVIDER)
    private readonly provider: VideoProviderPort,
    private readonly config: ConfigService,
  ) {}

  async execute(input: {
    lessonId: bigint;
    userId: string | null;
  }): Promise<VideoPlaybackResult> {
    // 1) Load lesson + course (single round trip in the courses context).
    const found = await this.courses.findLessonWithCourseByLessonId(input.lessonId);
    if (!found) throw new NotFoundException('Lesson not found.');
    const { course, lesson } = found;

    // 2) Enforce access BEFORE revealing any URL (legacy or managed). Reuses the
    //    exact lesson gate so preview lessons stay guest-playable.
    const enrollmentStatus = input.userId
      ? await this.enrollmentAccess.getEnrollmentStatus(input.userId, course.id)
      : null;
    const context = await this.accessContext.buildForCourse({
      userId: input.userId,
      course,
      enrollmentStatus,
    });
    if (!this.access.canAccessLesson({ context, course, lesson })) {
      throw new ForbiddenException('You do not have access to this lesson.');
    }

    // 3) No managed asset → fall back to the legacy external URL.
    const asset = await this.videoAssets.findByLessonId(input.lessonId);
    if (!asset) {
      return {
        playbackUrl: null,
        legacyContentUrl: lesson.contentUrl ?? null,
        thumbnailUrl: null,
        durationSecs: lesson.durationSecs ?? null,
        expiresAt: null,
      };
    }

    // 4) Asset present but not ready for playback.
    if (asset.status !== VideoAssetStatus.READY || !asset.playbackId) {
      throw new VideoAssetInvalidStateTransitionException(
        asset.status,
        VideoAssetStatus.READY,
      );
    }

    // 5) Sign a short-lived playback token and build the HLS URL.
    const ttlSeconds = Number(
      this.config.get<string>('VIDEO_PLAYBACK_TOKEN_TTL_SECONDS') ?? DEFAULT_TTL_SECONDS,
    );
    const token = this.provider.createSignedPlaybackToken(asset.playbackId, ttlSeconds);

    return {
      playbackUrl: `https://stream.mux.com/${asset.playbackId}.m3u8?token=${token}`,
      legacyContentUrl: null,
      thumbnailUrl: asset.thumbnailUrl ?? null,
      durationSecs: asset.durationSecs ?? null,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    };
  }
}
