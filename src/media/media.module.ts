import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiPipelineModule } from '../ai-pipeline/ai-pipeline.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CoursesModule } from '../courses/courses.module';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { VIDEO_ASSET_REPOSITORY } from './domain/repositories/video-asset.repository';
import { PrismaVideoAssetRepository } from './infrastructure/persistence/prisma-video-asset.repository';
import { VIDEO_PROVIDER } from './application/ports/video-provider.port';
import { MuxClientAdapter } from './infrastructure/mux/mux-client.adapter';
import { STORAGE_PROVIDER } from './application/ports/storage-provider.port';
import { S3StorageAdapter } from './infrastructure/storage/s3-storage.adapter';
import { VideoAssetTimeoutJob } from './infrastructure/jobs/video-asset-timeout.job';
import { InitiateVideoUploadUseCase } from './application/use-cases/initiate-video-upload.use-case';
import { HandleMuxWebhookUseCase } from './application/use-cases/handle-mux-webhook.use-case';
import { GetVideoPlaybackUrlUseCase } from './application/use-cases/get-video-playback-url.use-case';
import { AssignVideoToLessonUseCase } from './application/use-cases/assign-video-to-lesson.use-case';
import { GetInstructorVideoAssetsUseCase } from './application/use-cases/get-instructor-video-assets.use-case';
import { InstructorMediaController } from './presentation/controllers/instructor-media.controller';
import { MediaWebhookController } from './presentation/controllers/media-webhook.controller';
import { LessonPlaybackController } from './presentation/controllers/lesson-playback.controller';
import { InstructorRoleGuard } from '../instructor/presentation/guards/instructor-role.guard';
import { AiGenerationDispatchHandler } from './infrastructure/events/ai-generation-dispatch.handler';

// OutboxPublisher + InProcessDomainEventDispatcher come from the @Global EventsModule.
// CoursesModule exports COURSE_REPOSITORY, AccessContextBuilder, CourseAccessService.
// NOTE: @mux/mux-node, @aws-sdk/client-s3, jsonwebtoken are lazily required at
// runtime — run `npm install @mux/mux-node @aws-sdk/client-s3 jsonwebtoken`.
@Module({
  imports: [PrismaModule, CoursesModule, EnrollmentModule, ConfigModule, AiPipelineModule],
  controllers: [
    InstructorMediaController,
    MediaWebhookController,
    LessonPlaybackController,
  ],
  providers: [
    InstructorRoleGuard,
    VideoAssetTimeoutJob,
    PrismaVideoAssetRepository,
    { provide: VIDEO_ASSET_REPOSITORY, useExisting: PrismaVideoAssetRepository },
    { provide: VIDEO_PROVIDER, useClass: MuxClientAdapter },
    { provide: STORAGE_PROVIDER, useClass: S3StorageAdapter },
    InitiateVideoUploadUseCase,
    HandleMuxWebhookUseCase,
    GetVideoPlaybackUrlUseCase,
    AssignVideoToLessonUseCase,
    GetInstructorVideoAssetsUseCase,
    AiGenerationDispatchHandler,
  ],
  exports: [GetVideoPlaybackUrlUseCase],
})
export class MediaModule {}
