import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Matches, Min } from 'class-validator';
import { VideoAssetEntity } from '../../domain/entities/video-asset.entity';

const NUMERIC = /^\d+$/;

export class CreateUploadUrlDto {
  @ApiProperty({ example: '101', description: 'Course id (numeric string)' })
  @Matches(NUMERIC, { message: 'courseId must be a numeric string' })
  courseId!: string;

  @ApiPropertyOptional({ example: '5001', description: 'Lesson id (numeric string)' })
  @IsOptional()
  @Matches(NUMERIC, { message: 'lessonId must be a numeric string' })
  lessonId?: string;

  @ApiProperty({ example: 'lecture-1.mp4' })
  @IsString()
  fileName!: string;
}

export class AssignToLessonDto {
  @ApiProperty({ example: '5001', description: 'Lesson id (numeric string)' })
  @Matches(NUMERIC, { message: 'lessonId must be a numeric string' })
  lessonId!: string;
}

export class ListVideoAssetsQueryDto {
  @ApiProperty({ example: '101' })
  @Matches(NUMERIC, { message: 'courseId must be a numeric string' })
  courseId!: string;

  @ApiPropertyOptional({ description: 'Pagination cursor (asset id)' })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ example: 20 })
  @IsOptional()
  @IsInt()
  @Min(1)
  limit?: number;
}

export class UploadUrlResponseDto {
  @ApiProperty() assetId!: string;
  @ApiProperty() uploadUrl!: string;
  @ApiProperty() expiresAt!: string;
}

export class VideoAssetDto {
  @ApiProperty() id!: string;
  @ApiProperty() courseId!: string;
  @ApiProperty({ nullable: true }) lessonId!: string | null;
  @ApiProperty({ example: 'READY' }) status!: string;
  @ApiProperty() provider!: string;
  @ApiProperty({ nullable: true }) playbackId!: string | null;
  @ApiProperty({ nullable: true }) durationSecs!: number | null;
  @ApiProperty({ nullable: true }) thumbnailUrl!: string | null;
  @ApiProperty({ nullable: true }) failureReason!: string | null;
  @ApiProperty() createdAt!: string;

  static from(asset: VideoAssetEntity): VideoAssetDto {
    return {
      id: asset.id,
      courseId: asset.courseId.toString(),
      lessonId: asset.lessonId?.toString() ?? null,
      status: asset.status,
      provider: asset.provider,
      playbackId: asset.playbackId,
      durationSecs: asset.durationSecs,
      thumbnailUrl: asset.thumbnailUrl,
      failureReason: asset.failureReason,
      createdAt: asset.createdAt.toISOString(),
    };
  }
}

export class VideoAssetListResponseDto {
  @ApiProperty({ type: [VideoAssetDto] }) items!: VideoAssetDto[];
  @ApiProperty({ nullable: true }) nextCursor!: string | null;
}

export class PlaybackResponseDto {
  @ApiProperty({ nullable: true }) playbackUrl!: string | null;
  @ApiProperty({ nullable: true }) legacyContentUrl!: string | null;
  @ApiProperty({ nullable: true }) thumbnailUrl!: string | null;
  @ApiProperty({ nullable: true }) durationSecs!: number | null;
  @ApiProperty({ nullable: true }) expiresAt!: string | null;
}
