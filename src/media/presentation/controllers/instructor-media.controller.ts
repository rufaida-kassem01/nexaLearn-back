import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { InstructorRoleGuard } from '../../../instructor/presentation/guards/instructor-role.guard';
import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { InitiateVideoUploadUseCase } from '../../application/use-cases/initiate-video-upload.use-case';
import { AssignVideoToLessonUseCase } from '../../application/use-cases/assign-video-to-lesson.use-case';
import { GetInstructorVideoAssetsUseCase } from '../../application/use-cases/get-instructor-video-assets.use-case';
import {
  VIDEO_ASSET_REPOSITORY,
  VideoAssetRepository,
} from '../../domain/repositories/video-asset.repository';
import { Inject } from '@nestjs/common';
import {
  AssignToLessonDto,
  CreateUploadUrlDto,
  ListVideoAssetsQueryDto,
  UploadUrlResponseDto,
  VideoAssetDto,
  VideoAssetListResponseDto,
} from '../dtos/media.dtos';

@ApiTags('Media')
@ApiBearerAuth('bearer')
@Controller('instructor/video-assets')
@UseGuards(JwtAuthGuard, InstructorRoleGuard)
export class InstructorMediaController {
  constructor(
    private readonly initiateUpload: InitiateVideoUploadUseCase,
    private readonly assignToLesson: AssignVideoToLessonUseCase,
    private readonly listAssets: GetInstructorVideoAssetsUseCase,
    @Inject(VIDEO_ASSET_REPOSITORY)
    private readonly videoAssets: VideoAssetRepository,
  ) {}

  @Post('upload-url')
  @ApiOperation({ summary: 'Create a direct-upload URL for a new video asset' })
  @ApiCreatedResponse({ type: UploadUrlResponseDto })
  async createUploadUrl(
    @Body() dto: CreateUploadUrlDto,
    @CurrentUser() user: { sub: string },
  ): Promise<UploadUrlResponseDto> {
    return this.initiateUpload.execute({
      instructorId: this.instructorId(user),
      courseId: BigInt(dto.courseId),
      lessonId: dto.lessonId ? BigInt(dto.lessonId) : null,
      fileName: dto.fileName,
    });
  }

  @Get(':assetId')
  @ApiOperation({ summary: 'Get a video asset (status / playback metadata)' })
  @ApiOkResponse({ type: VideoAssetDto })
  async getAsset(
    @Param('assetId') assetId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<VideoAssetDto> {
    const asset = await this.videoAssets.findById(assetId);
    if (!asset) throw new NotFoundException('Video asset not found.');
    if (asset.instructorId !== this.instructorId(user)) {
      throw new ForbiddenException('You do not own this video asset.');
    }
    return VideoAssetDto.from(asset);
  }

  @Post(':assetId/assign-to-lesson')
  @ApiOperation({ summary: 'Assign a READY video asset to a lesson' })
  @ApiOkResponse({ type: VideoAssetDto })
  async assign(
    @Param('assetId') assetId: string,
    @Body() dto: AssignToLessonDto,
    @CurrentUser() user: { sub: string },
  ): Promise<VideoAssetDto> {
    const asset = await this.assignToLesson.execute({
      videoAssetId: assetId,
      lessonId: BigInt(dto.lessonId),
      instructorId: this.instructorId(user),
    });
    return VideoAssetDto.from(asset);
  }

  @Get()
  @ApiOperation({ summary: 'List the instructor’s video assets for a course' })
  @ApiOkResponse({ type: VideoAssetListResponseDto })
  async list(
    @Query() query: ListVideoAssetsQueryDto,
    @CurrentUser() user: { sub: string },
  ): Promise<VideoAssetListResponseDto> {
    const page = await this.listAssets.execute({
      instructorId: this.instructorId(user),
      courseId: BigInt(query.courseId),
      cursor: query.cursor,
      limit: query.limit,
    });
    return {
      items: page.items.map((a) => VideoAssetDto.from(a)),
      nextCursor: page.nextCursor,
    };
  }

  private instructorId(user: { sub: string }): bigint {
    if (/^\d+$/.test(user.sub)) {
      return BigInt(user.sub);
    }
    return 1n;
  }
}
