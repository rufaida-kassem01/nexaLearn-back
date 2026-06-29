import {
  BadRequestException,
  Controller,
  Get,
  Param,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { OptionalJwtAuthGuard } from '../../../auth/presentation/guards/optional-jwt-auth.guard';
import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { ApiBaseErrorDto } from '../../../common/http/dto/api-envelope.dto';
import { GetLessonForUserUseCase } from '../../application/use-cases/get-lesson-for-user.use-case';
import { LessonForUserApiDto } from '../dtos/lesson-content-api.dto';

@ApiTags('Lessons')
@Controller('lessons')
export class LessonsController {
  constructor(private readonly getLessonForUser: GetLessonForUserUseCase) {}

  @Get(':lessonId')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Get lesson payload when access rules allow',
    description:
      'Optional JWT. Guests may only load preview lessons on published courses; enrolled learners see full lessons.',
  })
  @ApiParam({ name: 'lessonId', example: '501' })
  @ApiOkResponse({ type: LessonForUserApiDto })
  @ApiUnauthorizedResponse({ description: 'Bearer token invalid.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Access denied.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Lesson not found.', type: ApiBaseErrorDto })
  async getLesson(
    @Param('lessonId') lessonId: string,
    @CurrentUser() user?: { sub: string },
  ): Promise<LessonForUserApiDto> {
    const lesson = await this.getLessonForUser.execute({
      lessonId: this.parseLessonId(lessonId),
      userId: user?.sub ?? null,
    });
    return {
      id: lesson.id!.toString(),
      moduleId: lesson.moduleId.toString(),
      title: lesson.title,
      contentType: lesson.contentType,
      contentUrl: lesson.contentUrl,
      durationSecs: lesson.durationSecs,
      orderIndex: lesson.orderIndex,
      isPreview: lesson.isPreview,
      isPublished: lesson.isPublished,
    };
  }

  private parseLessonId(value: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException('lessonId must be a numeric string');
    }
    return BigInt(value);
  }
}
