import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { CourseRepository } from '../../../courses/domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../../courses/domain/repositories/tokens';
import {
  VIDEO_ASSET_REPOSITORY,
  VideoAssetRepository,
} from '../../domain/repositories/video-asset.repository';
import { VideoAssetEntity } from '../../domain/entities/video-asset.entity';
import { VideoAssetStatus } from '../../domain/video-asset-status';
import { VideoAssetAssignedToLessonEvent } from '../../domain/events/video-asset.events';
import { toOutboxEvent } from '../media-event.util';

@Injectable()
export class AssignVideoToLessonUseCase {
  private readonly logger = new Logger(AssignVideoToLessonUseCase.name);

  constructor(
    @Inject(VIDEO_ASSET_REPOSITORY)
    private readonly videoAssets: VideoAssetRepository,
    @Inject(COURSE_REPOSITORY)
    private readonly courses: CourseRepository,
    private readonly outbox: OutboxPublisher,
  ) {}

  async execute(input: {
    videoAssetId: string;
    lessonId: bigint;
    instructorId: bigint;
  }): Promise<VideoAssetEntity> {
    // 1) Asset must exist, be owned by the caller, and be READY.
    const asset = await this.videoAssets.findById(input.videoAssetId);
    if (!asset) throw new NotFoundException('Video asset not found.');
    if (asset.instructorId !== input.instructorId) {
      throw new ForbiddenException('You do not own this video asset.');
    }
    if (asset.status !== VideoAssetStatus.READY) {
      throw new ConflictException('Only READY video assets can be assigned.');
    }

    // 2) Lesson must exist and belong to a course the caller owns.
    const found = await this.courses.findLessonWithCourseByLessonId(input.lessonId);
    if (!found) throw new NotFoundException('Lesson not found.');
    if (found.course.instructorId !== input.instructorId) {
      throw new ForbiddenException('You do not own this lesson’s course.');
    }

    // 3) Replace any incumbent asset on this lesson (allow replace).
    const incumbent = await this.videoAssets.findByLessonId(input.lessonId);
    const replacedAssetId =
      incumbent && incumbent.id !== asset.id ? incumbent.id : null;
    if (replacedAssetId) {
      this.logger.warn(
        `Replacing video asset on lesson ${input.lessonId.toString()}: ${replacedAssetId} → ${asset.id}`,
      );
    }

    // 4) + 5) + 6) Release old, assign new, update lesson, publish — atomically.
    await this.videoAssets.runInTransaction(async (tx) => {
      if (incumbent && incumbent.id !== asset.id) {
        incumbent.releaseFromLesson(); // clears unique lesson_id before reassign
        await this.videoAssets.save(incumbent, tx);
      }
      asset.assignToLesson(input.lessonId);
      await this.videoAssets.save(asset, tx);

      // Lesson-side value reference (kept consistent in the same transaction).
      await tx.lesson.update({
        where: { id: input.lessonId },
        data: { videoAssetId: asset.id },
      });

      await this.outbox.publish(
        tx,
        toOutboxEvent(
          new VideoAssetAssignedToLessonEvent({
            assetId: asset.id,
            lessonId: input.lessonId.toString(),
            courseId: asset.courseId.toString(),
            instructorId: asset.instructorId.toString(),
            replacedAssetId,
          }),
        ),
      );
    });

    return asset;
  }
}
