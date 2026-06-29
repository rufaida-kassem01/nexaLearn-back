import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiUnauthorizedResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiBaseErrorDto } from '../../../common/http/dto/api-envelope.dto';
import { AddLessonUseCase } from '../../application/use-cases/add-lesson.use-case';
import { AddModuleUseCase } from '../../application/use-cases/add-module.use-case';
import { CreateCourseUseCase } from '../../application/use-cases/create-course.use-case';
import { GetCourseUseCase } from '../../application/use-cases/get-course.use-case';
import { ListCoursesUseCase } from '../../application/use-cases/list-courses.use-case';
import { PublishCourseUseCase } from '../../application/use-cases/publish-course.use-case';
import { ReorderLessonsUseCase } from '../../application/use-cases/reorder-lessons.use-case';
import { ReorderModulesUseCase } from '../../application/use-cases/reorder-modules.use-case';
import { GetCourseContentForUserUseCase } from '../../application/use-cases/get-course-content-for-user.use-case';
import { CourseLevel } from '../../domain/entities/course.entity';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../../auth/presentation/guards/optional-jwt-auth.guard';
import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { CourseOwnerGuard } from '../guards/course-owner.guard';
import { AddLessonRequestDto } from '../dtos/add-lesson.request';
import { AddModuleRequestDto } from '../dtos/add-module.request';
import {
  AddLessonApiResponseDto,
  AddModuleApiResponseDto,
  CreateCourseApiResponseDto,
  GetCourseApiResponseDto,
  ListCoursesApiResponseDto,
} from '../dtos/course-api-response.dto';
import { CreateCourseRequestDto } from '../dtos/create-course.request';
import { ReorderLessonsRequestDto } from '../dtos/reorder-lessons.request';
import { ReorderModulesRequestDto } from '../dtos/reorder-modules.request';
import { CourseContentForUserApiDto } from '../dtos/lesson-content-api.dto';
import { ListCoursesQueryDto } from '../dtos/list-courses-query.dto';
import { PrismaService } from '../../../prisma/prisma.service';

@ApiTags('Courses')
@ApiBearerAuth('bearer')
@Controller('courses')
export class CoursesController {
  constructor(
    private readonly createCourseUseCase: CreateCourseUseCase,
    private readonly addModuleUseCase: AddModuleUseCase,
    private readonly addLessonUseCase: AddLessonUseCase,
    private readonly getCourseUseCase: GetCourseUseCase,
    private readonly listCoursesUseCase: ListCoursesUseCase,
    private readonly reorderModulesUseCase: ReorderModulesUseCase,
    private readonly reorderLessonsUseCase: ReorderLessonsUseCase,
    private readonly publishCourseUseCase: PublishCourseUseCase,
    private readonly getCourseContentForUser: GetCourseContentForUserUseCase,
    private readonly prisma: PrismaService,
  ) {}

  @Get(':courseId/content')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Course content tree for the current viewer',
    description:
      'Optional JWT. Returns published modules/lessons for learners; staff see full structure. Lessons include a locked flag when the viewer lacks enrollment/preview access.',
  })
  @ApiParam({
    name: 'courseId',
    example: '101',
    description: 'Course identifier as a numeric string.',
  })
  @ApiOkResponse({
    description: 'Filtered course content.',
    type: CourseContentForUserApiDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid courseId.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Bearer token invalid.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({
    description: 'Access denied.',
    type: ApiBaseErrorDto,
  })
  @ApiNotFoundResponse({
    description: 'Course not found.',
    type: ApiBaseErrorDto,
  })
  async getCourseContent(
    @Param('courseId') courseId: string,
    @CurrentUser() user?: { sub: string },
  ) {
    return this.getCourseContentForUser.execute({
      courseId: this.parseBigIntId(courseId, 'courseId'),
      userId: user?.sub ?? null,
    });
  }

  @Get()
  @ApiOperation({
    summary: 'List courses',
    description:
      'Returns a cursor-paginated page of active courses including nested modules and lessons.',
  })
  @ApiOkResponse({
    description: 'Courses fetched successfully.',
    type: ListCoursesApiResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid request.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Resource not found.',
    type: ApiBaseErrorDto,
  })
  async listCourses(
    @Query() query: ListCoursesQueryDto,
  ) {
    return this.listCoursesUseCase.execute({
      limit: query.limit,
      cursor: query.cursor ? this.parseBigIntId(query.cursor, 'cursor') : null,
    });
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new course',
    description: 'Creates a course record with catalog and pricing metadata.',
  })
  @ApiCreatedResponse({
    description: 'Course created successfully.',
    type: CreateCourseApiResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid request body.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Resource not found.',
    type: ApiBaseErrorDto,
  })
  async createCourse(
    @Body() dto: CreateCourseRequestDto,
    @CurrentUser() user: { sub: string },
  ) {
    const course = await this.createCourseUseCase.execute({
      instructorId: BigInt(dto.instructorId),
      categoryId: dto.categoryId ? BigInt(dto.categoryId) : null,
      title: dto.title,
      subtitle: dto.subtitle,
      description: dto.description,
      language: dto.language,
      level: dto.level as CourseLevel,
      thumbnailUrl: dto.thumbnailUrl,
      previewVideoUrl: dto.previewVideoUrl,
      isFree: dto.isFree,
      basePrice: dto.basePrice,
    });
    return course;
  }

  @Get(':courseId')
  @ApiOperation({
    summary: 'Get course by id',
    description: 'Returns one course with nested modules and lessons.',
  })
  @ApiParam({
    name: 'courseId',
    example: '101',
    description: 'Course identifier as a numeric string.',
  })
  @ApiOkResponse({
    description: 'Course fetched successfully.',
    type: GetCourseApiResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid courseId.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Course not found.',
    type: ApiBaseErrorDto,
  })
  async getCourse(@Param('courseId') courseId: string) {
    return this.getCourseUseCase.execute(
      this.parseBigIntId(courseId, 'courseId'),
    );
  }

  @Post(':courseId/modules')
  @UseGuards(JwtAuthGuard, CourseOwnerGuard)
  @ApiBearerAuth('bearer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Add a module to a course',
    description: 'Creates and attaches a module to the specified course.',
  })
  @ApiCreatedResponse({
    description: 'Module added successfully.',
    type: AddModuleApiResponseDto,
  })
  @ApiParam({
    name: 'courseId',
    example: '101',
    description: 'Course identifier as a numeric string.',
  })
  @ApiNotFoundResponse({
    description: 'Course not found.',
    type: ApiBaseErrorDto,
  })
  @ApiConflictResponse({
    description: 'Duplicate module orderIndex.',
    type: ApiBaseErrorDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid request body.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  async addModule(
    @Param('courseId') courseId: string,
    @Body() dto: AddModuleRequestDto,
  ) {
    const module = await this.addModuleUseCase.execute({
      courseId: this.parseBigIntId(courseId, 'courseId'),
      title: dto.title,
      description: dto.description,
      orderIndex: dto.orderIndex,
      isPublished: dto.isPublished,
      idempotencyKey: dto.idempotencyKey,
    });
    return module;
  }

  @Post(':courseId/modules/:moduleId/lessons')
  @UseGuards(JwtAuthGuard, CourseOwnerGuard)
  @ApiBearerAuth('bearer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Add a lesson to a module',
    description: 'Creates and attaches a lesson to a module in a course.',
  })
  @ApiCreatedResponse({
    description: 'Lesson added successfully.',
    type: AddLessonApiResponseDto,
  })
  @ApiParam({
    name: 'courseId',
    example: '101',
    description: 'Course identifier as a numeric string.',
  })
  @ApiParam({
    name: 'moduleId',
    example: '220',
    description: 'Module identifier as a numeric string.',
  })
  @ApiNotFoundResponse({
    description: 'Course or module not found.',
    type: ApiBaseErrorDto,
  })
  @ApiConflictResponse({
    description: 'Duplicate lesson orderIndex.',
    type: ApiBaseErrorDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid request body.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  async addLesson(
    @Param('courseId') courseId: string,
    @Param('moduleId') moduleId: string,
    @Body() dto: AddLessonRequestDto,
  ) {
    const lesson = await this.addLessonUseCase.execute({
      courseId: this.parseBigIntId(courseId, 'courseId'),
      moduleId: this.parseBigIntId(moduleId, 'moduleId'),
      title: dto.title,
      contentType: dto.contentType,
      contentUrl: dto.contentUrl,
      durationSecs: dto.durationSecs,
      orderIndex: dto.orderIndex,
      isPreview: dto.isPreview,
      isPublished: dto.isPublished,
      transcript: dto.transcript,
      idempotencyKey: dto.idempotencyKey,
    });
    return lesson;
  }

  @Patch(':courseId/modules/reorder')
  @UseGuards(JwtAuthGuard, CourseOwnerGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Reorder modules',
    description:
      'Reorders all modules in the course using the provided id list.',
  })
  @ApiOkResponse({
    description: 'Modules reordered successfully.',
    type: GetCourseApiResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid payload.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Course not found.',
    type: ApiBaseErrorDto,
  })
  async reorderModules(
    @Param('courseId') courseId: string,
    @Body() dto: ReorderModulesRequestDto,
  ) {
    return this.reorderModulesUseCase.execute({
      courseId: this.parseBigIntId(courseId, 'courseId'),
      moduleIdsInOrder: dto.moduleIdsInOrder,
    });
  }

  @Patch(':courseId/modules/:moduleId/lessons/reorder')
  @UseGuards(JwtAuthGuard, CourseOwnerGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Reorder lessons',
    description: 'Reorders all lessons in a module using the provided id list.',
  })
  @ApiOkResponse({
    description: 'Lessons reordered successfully.',
    type: GetCourseApiResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid payload.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Course or module not found.',
    type: ApiBaseErrorDto,
  })
  async reorderLessons(
    @Param('courseId') courseId: string,
    @Param('moduleId') moduleId: string,
    @Body() dto: ReorderLessonsRequestDto,
  ) {
    return this.reorderLessonsUseCase.execute({
      courseId: this.parseBigIntId(courseId, 'courseId'),
      moduleId: this.parseBigIntId(moduleId, 'moduleId'),
      lessonIdsInOrder: dto.lessonIdsInOrder,
    });
  }

  @Post(':courseId/publish')
  @UseGuards(JwtAuthGuard, CourseOwnerGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({
    summary: 'Publish course',
    description: 'Publishes a course after validating publish invariants.',
  })
  @ApiOkResponse({
    description: 'Course published successfully.',
    type: GetCourseApiResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid request.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Course not found.',
    type: ApiBaseErrorDto,
  })
  async publishCourse(@Param('courseId') courseId: string) {
    return this.publishCourseUseCase.execute(
      this.parseBigIntId(courseId, 'courseId'),
    );
  }

  @Patch(':courseId')
  @UseGuards(JwtAuthGuard, CourseOwnerGuard)
  @ApiBearerAuth('bearer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update course metadata' })
  @ApiOkResponse({ description: 'Course updated.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Forbidden.' })
  @ApiNotFoundResponse({ description: 'Course not found.' })
  async updateCourse(
    @Param('courseId') courseId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    const id = this.parseBigIntId(courseId, 'courseId');

    const allowed = [
      'title', 'subtitle', 'description', 'language', 'level',
      'thumbnailUrl', 'previewVideoUrl', 'isFree', 'basePrice', 'categoryId',
    ];

    const data: Record<string, unknown> = {};
    for (const key of allowed) {
      if (key in dto) {
        if (key === 'categoryId' && dto[key] != null) {
          data.categoryId = BigInt(dto[key] as string);
        } else {
          data[key] = dto[key];
        }
      }
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No updatable fields provided.');
    }

    const raw = await this.prisma.course.update({
      where: { id },
      data,
    });

    return {
      ...raw,
      id: raw.id.toString(),
      instructorId: raw.instructorId.toString(),
      categoryId: raw.categoryId?.toString() ?? null,
      basePrice: Number(raw.basePrice),
      ratingAvg: Number(raw.ratingAvg),
      createdAt: raw.createdAt.toISOString(),
      updatedAt: raw.updatedAt.toISOString(),
    };
  }

  @Delete(':courseId')
  @UseGuards(JwtAuthGuard, CourseOwnerGuard)
  @ApiBearerAuth('bearer')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete (soft) a course' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Forbidden.' })
  @ApiNotFoundResponse({ description: 'Course not found.' })
  async deleteCourse(
    @Param('courseId') courseId: string,
  ) {
    const id = this.parseBigIntId(courseId, 'courseId');

    const existing = await this.prisma.course.findUnique({ where: { id } });
    if (!existing) {
      throw new (await import('@nestjs/common')).NotFoundException('Course not found');
    }

    await this.prisma.course.update({
      where: { id },
      data: { isDeleted: true },
    });
  }

  private parseBigIntId(value: string, fieldName: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${fieldName} must be a numeric string`);
    }
    return BigInt(value);
  }

}
