import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import {
  CourseDetailAnalyticsDto,
  CourseSummaryDto,
  LessonEngagementDto,
  PaginatedStudentsDto,
  QuizStatsDto,
  RevenueBreakdownDto,
} from '../../application/dtos/analytics.dtos';
import { GetCourseDetailAnalyticsUseCase } from '../../application/use-cases/get-course-detail-analytics.use-case';
import { GetCourseSummariesUseCase } from '../../application/use-cases/get-course-summaries.use-case';
import { GetEnrolledStudentsUseCase } from '../../application/use-cases/get-enrolled-students.use-case';
import { GetLessonEngagementUseCase } from '../../application/use-cases/get-lesson-engagement.use-case';
import { GetQuizStatsUseCase } from '../../application/use-cases/get-quiz-stats.use-case';
import { GetRevenueBreakdownUseCase } from '../../application/use-cases/get-revenue-breakdown.use-case';
import { PrismaService } from '../../../prisma/prisma.service';
import { InstructorRoleGuard } from '../guards/instructor-role.guard';
import {
  AnalyticsDateRangeQueryDto,
  RevenueQueryDto,
  StudentsQueryDto,
} from '../dtos/analytics-query.dtos';

@ApiTags('Instructor Analytics')
@ApiBearerAuth('bearer')
@Controller('instructor/analytics')
@UseGuards(JwtAuthGuard, InstructorRoleGuard)
@ApiUnauthorizedResponse({ description: 'Unauthorized.' })
@ApiForbiddenResponse({ description: 'Not an instructor.' })
export class AnalyticsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly getCourseSummaries: GetCourseSummariesUseCase,
    private readonly getCourseDetail: GetCourseDetailAnalyticsUseCase,
    private readonly getLessonEngagement: GetLessonEngagementUseCase,
    private readonly getRevenueBreakdown: GetRevenueBreakdownUseCase,
    private readonly getEnrolledStudents: GetEnrolledStudentsUseCase,
    private readonly getQuizStats: GetQuizStatsUseCase,
  ) {}

  /**
   * The instructor identity is ALWAYS derived from the JWT (user.sub), never
   * from the request. Course.instructorId is a BigInt; ownership of each
   * courseId is enforced inside the query service (404 when not owned).
   *
   * Supports two conventions:
   *  1. Numeric sub (test convention) — used directly as BigInt.
   *  2. UUID sub (production) — looked up via InstructorProfile.userId
   *     to obtain the auto-increment BigInt id.
   */
  private async instructorId(user: { sub: string }): Promise<bigint> {
    if (/^\d+$/.test(user.sub)) {
      return BigInt(user.sub);
    }
    const profile = await this.prisma.instructorProfile.findUnique({
      where: { userId: user.sub },
      select: { id: true },
    });
    if (!profile) {
      throw new BadRequestException('Invalid instructor identity.');
    }
    return profile.id;
  }

  private parseCourseId(courseId: string): bigint {
    if (!/^\d+$/.test(courseId)) {
      throw new BadRequestException('courseId must be a positive integer.');
    }
    return BigInt(courseId);
  }

  @Get()
  @ApiOperation({
    summary: 'Summary analytics for all my courses',
    description: 'One batched aggregation across the instructor\'s courses (no per-course fan-out). Sorted by enrollments DESC.',
  })
  @ApiOkResponse({ type: [CourseSummaryDto] })
  async listSummaries(@CurrentUser() user: { sub: string }): Promise<CourseSummaryDto[]> {
    return this.getCourseSummaries.execute({ instructorId: await this.instructorId(user) });
  }

  @Get(':courseId')
  @ApiOperation({
    summary: 'Detailed analytics for one course',
    description: 'Enrollment, revenue, completion, reviews, quiz and discussion metrics. Optional date window (from/to) filters enrollments and revenue by their own timestamps.',
  })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiQuery({ name: 'from', required: false, example: '2026-01-01' })
  @ApiQuery({ name: 'to', required: false, example: '2026-06-30' })
  @ApiOkResponse({ type: CourseDetailAnalyticsDto })
  @ApiNotFoundResponse({ description: 'Course not found or not owned by this instructor.' })
  async courseDetail(
    @CurrentUser() user: { sub: string },
    @Param('courseId') courseId: string,
    @Query() query: AnalyticsDateRangeQueryDto,
  ): Promise<CourseDetailAnalyticsDto> {
    let dateFilter: { from: Date; to: Date } | undefined;
    if (query.from || query.to) {
      if (!query.from || !query.to) {
        throw new BadRequestException('Both "from" and "to" must be provided together.');
      }
      const from = new Date(query.from);
      const to = new Date(query.to);
      if (from > to) {
        throw new BadRequestException('"from" must not be after "to".');
      }
      dateFilter = { from, to };
    }

    return this.getCourseDetail.execute({
      instructorId: await this.instructorId(user),
      courseId: this.parseCourseId(courseId),
      dateFilter,
    });
  }

  @Get(':courseId/lessons')
  @ApiOperation({
    summary: 'Lesson engagement breakdown',
    description: 'Per-lesson views, completions, completion rate, average watch time, dropoff rate vs the previous lesson, and quiz pass rate. Ordered by course position.',
  })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({ type: [LessonEngagementDto] })
  @ApiNotFoundResponse({ description: 'Course not found or not owned by this instructor.' })
  async lessonEngagement(
    @CurrentUser() user: { sub: string },
    @Param('courseId') courseId: string,
  ): Promise<LessonEngagementDto[]> {
    return this.getLessonEngagement.execute({
      instructorId: await this.instructorId(user),
      courseId: this.parseCourseId(courseId),
    });
  }

  @Get(':courseId/revenue')
  @ApiOperation({
    summary: 'Revenue with monthly breakdown',
    description: 'Gross, refunds and net (after platform fee), plus a monthly series. Charges and refunds are aggregated separately. Optional year filter.',
  })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiQuery({ name: 'year', required: false, example: 2026 })
  @ApiOkResponse({ type: RevenueBreakdownDto })
  @ApiNotFoundResponse({ description: 'Course not found or not owned by this instructor.' })
  async revenue(
    @CurrentUser() user: { sub: string },
    @Param('courseId') courseId: string,
    @Query() query: RevenueQueryDto,
  ): Promise<RevenueBreakdownDto> {
    return this.getRevenueBreakdown.execute({
      instructorId: await this.instructorId(user),
      courseId: this.parseCourseId(courseId),
      year: query.year,
    });
  }

  @Get(':courseId/students')
  @ApiOperation({
    summary: 'Enrolled students (paginated)',
    description: 'Keyset-paginated roster: username (never email), enrollment status, progress, last activity and certificate status. Cannot reveal other enrollments.',
  })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false, example: 25 })
  @ApiOkResponse({ type: PaginatedStudentsDto })
  @ApiNotFoundResponse({ description: 'Course not found or not owned by this instructor.' })
  async students(
    @CurrentUser() user: { sub: string },
    @Param('courseId') courseId: string,
    @Query() query: StudentsQueryDto,
  ): Promise<PaginatedStudentsDto> {
    return this.getEnrolledStudents.execute({
      instructorId: await this.instructorId(user),
      courseId: this.parseCourseId(courseId),
      cursor: query.cursor,
      limit: query.limit,
    });
  }

  @Get(':courseId/quiz-stats')
  @ApiOperation({
    summary: 'Quiz pass rates per lesson',
    description: 'Per-quiz attempt counts, pass rate and average score over finished attempts. Ordered by lesson position.',
  })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({ type: [QuizStatsDto] })
  @ApiNotFoundResponse({ description: 'Course not found or not owned by this instructor.' })
  async quizStats(
    @CurrentUser() user: { sub: string },
    @Param('courseId') courseId: string,
  ): Promise<QuizStatsDto[]> {
    return this.getQuizStats.execute({
      instructorId: await this.instructorId(user),
      courseId: this.parseCourseId(courseId),
    });
  }
}
