import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import { ReviewFlagReason } from '../domain/review-status';
import { CreateReviewUseCase } from '../application/use-cases/create-review.use-case';
import { UpdateReviewUseCase } from '../application/use-cases/update-review.use-case';
import { DeleteReviewUseCase } from '../application/use-cases/delete-review.use-case';
import { GetCourseReviewsUseCase } from '../application/use-cases/get-course-reviews.use-case';
import { FlagReviewUseCase } from '../application/use-cases/flag-review.use-case';
import {
  CreateReviewDto,
  FlagReviewDto,
  UpdateReviewDto,
} from './dtos/review-request.dtos';
import {
  CourseReviewsResponseDto,
  ReviewResponseDto,
} from './dtos/review-response.dtos';

@ApiTags('Reviews')
@Controller()
export class ReviewsController {
  constructor(
    private readonly createReview: CreateReviewUseCase,
    private readonly updateReview: UpdateReviewUseCase,
    private readonly deleteReview: DeleteReviewUseCase,
    private readonly getCourseReviews: GetCourseReviewsUseCase,
    private readonly flagReview: FlagReviewUseCase,
  ) {}

  @Post('courses/:courseId/reviews')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Create or replace the caller’s review for a course' })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiCreatedResponse({ type: ReviewResponseDto, description: 'Review created/updated.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Not eligible to review.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Course not found.', type: ApiBaseErrorDto })
  async create(
    @Param('courseId') courseIdRaw: string,
    @Body() dto: CreateReviewDto,
    @CurrentUser() user: { sub: string },
  ): Promise<ReviewResponseDto> {
    const courseId = this.parseBigIntId(courseIdRaw, 'courseId');
    return this.createReview.execute({
      userId: user.sub,
      courseId,
      rating: dto.rating,
      title: dto.title ?? null,
      body: dto.body ?? null,
      idempotencyKey: dto.idempotencyKey ?? null,
    });
  }

  @Get('courses/:courseId/reviews')
  @ApiOperation({ summary: 'List published reviews for a course (paginated)' })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({ type: CourseReviewsResponseDto, description: 'Course reviews.' })
  async list(
    @Param('courseId') courseIdRaw: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ): Promise<CourseReviewsResponseDto> {
    const courseId = this.parseBigIntId(courseIdRaw, 'courseId');
    return this.getCourseReviews.execute({
      courseId,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Patch('reviews/:reviewId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update the caller’s review' })
  @ApiParam({ name: 'reviewId', example: 'a1b2c3' })
  @ApiOkResponse({ type: ReviewResponseDto, description: 'Review updated.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Not the review owner.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Review not found.', type: ApiBaseErrorDto })
  async update(
    @Param('reviewId') reviewId: string,
    @Body() dto: UpdateReviewDto,
    @CurrentUser() user: { sub: string },
  ): Promise<ReviewResponseDto> {
    return this.updateReview.execute({
      requesterId: user.sub,
      reviewId,
      rating: dto.rating,
      title: dto.title,
      body: dto.body,
    });
  }

  @Delete('reviews/:reviewId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete the caller’s review' })
  @ApiParam({ name: 'reviewId', example: 'a1b2c3' })
  @ApiNoContentResponse({ description: 'Review deleted.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Not the review owner.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Review not found.', type: ApiBaseErrorDto })
  async remove(
    @Param('reviewId') reviewId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<void> {
    await this.deleteReview.execute({ requesterId: user.sub, reviewId });
  }

  @Post('reviews/:reviewId/flags')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Report a review for moderation' })
  @ApiParam({ name: 'reviewId', example: 'a1b2c3' })
  @ApiCreatedResponse({ type: ReviewResponseDto, description: 'Review flagged.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Review not found.', type: ApiBaseErrorDto })
  async flag(
    @Param('reviewId') reviewId: string,
    @Body() dto: FlagReviewDto,
    @CurrentUser() user: { sub: string },
  ): Promise<ReviewResponseDto> {
    return this.flagReview.execute({
      reviewId,
      reason: dto.reason ?? ReviewFlagReason.USER_REPORTED,
      reportedByUserId: user.sub,
    });
  }

  private parseBigIntId(value: string, fieldName: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${fieldName} must be a numeric string`);
    }
    return BigInt(value);
  }
}
