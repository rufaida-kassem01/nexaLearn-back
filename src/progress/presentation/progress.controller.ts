import { BadRequestException, Controller, Get, Param, Post, Body, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator';
import { UpdateLessonProgressUseCase } from '../application/use-cases/update-lesson-progress.use-case';
import { GetLessonProgressUseCase } from '../application/use-cases/get-lesson-progress.use-case';
import { UpdateLessonProgressDto } from './dtos/update-lesson-progress.dto';
import { GetCourseProgressUseCase } from '../application/use-cases/get-course-progress.use-case';
import { GetResumeUseCase } from '../application/use-cases/get-resume.use-case';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import {
  CourseProgressResponseDto,
  LessonProgressResponseDto,
  ResumeResponseDto,
  UpdateLessonProgressResponseDto,
} from './dtos/progress-response.dtos';

@ApiTags('Progress')
@ApiBearerAuth('bearer')
@Controller()
@UseGuards(JwtAuthGuard)
export class ProgressController {
  constructor(
    private readonly updateLessonProgress: UpdateLessonProgressUseCase,
    private readonly getLessonProgress: GetLessonProgressUseCase,
    private readonly courseProgress: GetCourseProgressUseCase,
    private readonly resume: GetResumeUseCase,
  ) {}

  @Post('lessons/:lessonId/progress')
  @ApiOperation({ summary: 'Update lesson progress' })
  @ApiParam({ name: 'lessonId', example: '501' })
  @ApiBody({ type: UpdateLessonProgressDto })
  @ApiOkResponse({ description: 'Progress updated.', type: UpdateLessonProgressResponseDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Access denied.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Lesson not found.', type: ApiBaseErrorDto })
  async update(
    @Param('lessonId') lessonIdRaw: string,
    @Body() dto: UpdateLessonProgressDto,
    @CurrentUser() user: { sub: string },
  ) {
    const lessonId = this.parseBigIntId(lessonIdRaw, 'lessonId');
    return this.updateLessonProgress.execute({
      userId: user.sub,
      lessonId,
      watchedSeconds: dto.watchedSeconds,
      lastPosition: dto.lastPosition,
      idempotencyKey: dto.idempotencyKey ?? null,
    });
  }

  @Get('lessons/:lessonId/progress')
  @ApiOperation({ summary: 'Get lesson progress' })
  @ApiParam({ name: 'lessonId', example: '501' })
  @ApiOkResponse({ type: LessonProgressResponseDto, description: 'Lesson progress (or null).' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Access denied.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Lesson not found.', type: ApiBaseErrorDto })
  async getLesson(
    @Param('lessonId') lessonIdRaw: string,
    @CurrentUser() user: { sub: string },
  ) {
    const lessonId = this.parseBigIntId(lessonIdRaw, 'lessonId');
    return this.getLessonProgress.execute({ userId: user.sub, lessonId });
  }

  @Get('courses/:courseId/progress')
  @ApiOperation({ summary: 'Get course progress projection' })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({ type: CourseProgressResponseDto, description: 'Course progress (or null).' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Access denied.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Course not found.', type: ApiBaseErrorDto })
  async getCourse(@Param('courseId') courseIdRaw: string, @CurrentUser() user: { sub: string }) {
    const courseId = this.parseBigIntId(courseIdRaw, 'courseId');
    return this.courseProgress.execute({ userId: user.sub, courseId });
  }

  @Get('courses/:courseId/resume')
  @ApiOperation({ summary: 'Get resume playback info' })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({ type: ResumeResponseDto, description: 'Resume view (or null).' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Access denied.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Course not found.', type: ApiBaseErrorDto })
  async getResume(@Param('courseId') courseIdRaw: string, @CurrentUser() user: { sub: string }) {
    const courseId = this.parseBigIntId(courseIdRaw, 'courseId');
    return this.resume.execute({ userId: user.sub, courseId });
  }

  private parseBigIntId(value: string, fieldName: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${fieldName} must be a numeric string`);
    }
    return BigInt(value);
  }
}

