import {
  BadRequestException,
  Controller,
  Get,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { OptionalJwtAuthGuard } from '../../../auth/presentation/guards/optional-jwt-auth.guard';
import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { GetVideoPlaybackUrlUseCase } from '../../application/use-cases/get-video-playback-url.use-case';
import { PlaybackResponseDto } from '../dtos/media.dtos';

@ApiTags('Media')
@Controller('lessons')
export class LessonPlaybackController {
  constructor(private readonly getPlayback: GetVideoPlaybackUrlUseCase) {}

  @Get(':lessonId/playback')
  @UseGuards(OptionalJwtAuthGuard) // guests may play preview lessons
  @ApiOperation({ summary: 'Get a signed playback URL for a lesson’s video' })
  @ApiParam({ name: 'lessonId', example: '5001' })
  @ApiOkResponse({ type: PlaybackResponseDto })
  async playback(
    @Param('lessonId') lessonIdRaw: string,
    @CurrentUser() user: { sub: string } | undefined,
  ): Promise<PlaybackResponseDto> {
    if (!/^\d+$/.test(lessonIdRaw)) {
      throw new BadRequestException('lessonId must be a numeric string');
    }
    return this.getPlayback.execute({
      lessonId: BigInt(lessonIdRaw),
      userId: user?.sub ?? null,
    });
  }
}
