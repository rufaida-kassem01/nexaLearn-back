import { Inject, Injectable } from '@nestjs/common';
import {
  VIDEO_ASSET_REPOSITORY,
  VideoAssetRepository,
} from '../../domain/repositories/video-asset.repository';
import { VideoAssetEntity } from '../../domain/entities/video-asset.entity';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export interface InstructorVideoAssetsResult {
  items: VideoAssetEntity[];
  nextCursor: string | null;
}

@Injectable()
export class GetInstructorVideoAssetsUseCase {
  constructor(
    @Inject(VIDEO_ASSET_REPOSITORY)
    private readonly videoAssets: VideoAssetRepository,
  ) {}

  async execute(input: {
    instructorId: bigint;
    courseId: bigint;
    cursor?: string;
    limit?: number;
  }): Promise<InstructorVideoAssetsResult> {
    const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(input.limit ?? DEFAULT_LIMIT)));
    return this.videoAssets.findByInstructorAndCourse(
      input.instructorId,
      input.courseId,
      input.cursor ?? null,
      limit,
    );
  }
}
