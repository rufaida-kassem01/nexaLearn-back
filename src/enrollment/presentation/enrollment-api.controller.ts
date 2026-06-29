import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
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
import { EnrollUserInCourseUseCase } from '../application/use-cases/enroll-user-in-course.use-case';
import { CancelEnrollmentUseCase } from '../application/use-cases/cancel-enrollment.use-case';
import { RefundEnrollmentUseCase } from '../application/use-cases/refund-enrollment.use-case';
import { ConfirmEnrollmentPaymentUseCase } from '../application/use-cases/confirm-enrollment-payment.use-case';
import { GetMyEnrollmentUseCase } from '../application/use-cases/get-my-enrollment.use-case';
import {
  ConfirmPaymentRequestDto,
  EnrollmentApiResponseDto,
  EnrollmentListApiResponseDto,
  EnrollmentResponseDataDto,
} from './dtos/enrollment-swagger.dto';
import { EnrollmentIdempotent } from './enrollment-idempotent.metadata';
import { EnrollmentIdempotencyInterceptor } from './interceptors/enrollment-idempotency.interceptor';

@ApiTags('Enrollment')
@ApiBearerAuth('bearer')
@Controller('courses')
@UseGuards(JwtAuthGuard)
@UseInterceptors(EnrollmentIdempotencyInterceptor)
export class EnrollmentApiController {
  constructor(
    private readonly enrollUser: EnrollUserInCourseUseCase,
    private readonly confirmPayment: ConfirmEnrollmentPaymentUseCase,
    private readonly cancelEnrollment: CancelEnrollmentUseCase,
    private readonly refundEnrollment: RefundEnrollmentUseCase,
    private readonly getMyEnrollment: GetMyEnrollmentUseCase,
  ) {}

  @Post(':courseId/enroll')
  @EnrollmentIdempotent('enroll')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Start enrollment process (checkout)',
    description: `
    Creates an enrollment in PENDING state for paid courses or ACTIVE state for free courses.
    
    **Business Rules:**
    - Free courses: Enrollment becomes ACTIVE immediately
    - Paid courses: Enrollment remains PENDING until payment confirmation
    - Users cannot enroll in the same course twice
    - Idempotent operation based on Idempotency-Key
    
    **Authentication:** Required (JWT Bearer token)
    `,
  })
  @ApiParam({ name: 'courseId', example: '123', description: 'Course identifier (BigInt as string)' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Client-generated key; same key + same body replays the same response.',
  })
  @ApiCreatedResponse({ description: 'Enrollment created successfully.', type: EnrollmentApiResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid courseId format or missing Idempotency-Key.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT token.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Access denied (course not found or other business rule violation).', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Course not found.', type: ApiBaseErrorDto })
  @ApiConflictResponse({
    description: 'Already enrolled, idempotency conflict, or post-refund blocked.',
    type: ApiBaseErrorDto,
  })
  async enroll(
    @Param('courseId') courseId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<EnrollmentApiResponseDto> {
    const entity = await this.enrollUser.execute({
      userId: user.sub,
      courseId: this.parseCourseId(courseId),
    });
    return {
      success: true,
      error: null,
      data: this.toDto(entity),
    };
  }

  @Post(':courseId/enroll/confirm-payment')
  @EnrollmentIdempotent('confirm-payment')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm payment (simulated)',
    description: 'Moves enrollment from PENDING to ACTIVE. Simulates payment gateway success.',
  })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOkResponse({ description: 'Enrollment activated.', type: EnrollmentApiResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid state or missing Idempotency-Key.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Enrollment not found.', type: ApiBaseErrorDto })
  @ApiConflictResponse({ description: 'Idempotency conflict.', type: ApiBaseErrorDto })
  async confirmPaymentRoute(
    @Param('courseId') courseId: string,
    @CurrentUser() user: { sub: string },
    @Body() dto: ConfirmPaymentRequestDto,
  ): Promise<EnrollmentApiResponseDto> {
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : undefined;
    if (dto.paidAt && Number.isNaN(paidAt?.getTime())) {
      throw new BadRequestException('paidAt must be a valid ISO date string.');
    }
    const entity = await this.confirmPayment.execute({
      userId: user.sub,
      courseId: this.parseCourseId(courseId),
      paidAt,
    });
    return {
      success: true,
      error: null,
      data: this.toDto(entity),
    };
  }

  @Post(':courseId/enroll/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel enrollment', description: 'Allowed from PENDING or ACTIVE → CANCELLED.' })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({ type: EnrollmentApiResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid state transition.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Enrollment not found.', type: ApiBaseErrorDto })
  async cancel(
    @Param('courseId') courseId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<EnrollmentApiResponseDto> {
    const entity = await this.cancelEnrollment.execute({
      userId: user.sub,
      courseId: this.parseCourseId(courseId),
    });
    return {
      success: true,
      error: null,
      data: this.toDto(entity),
    };
  }

  @Post(':courseId/enroll/refund')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Refund enrollment',
    description: 'ACTIVE only; subject to refund policy (time + usage).',
  })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({ type: EnrollmentApiResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid state.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Refund not allowed by policy.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Enrollment not found.', type: ApiBaseErrorDto })
  async refund(
    @Param('courseId') courseId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<EnrollmentApiResponseDto> {
    const entity = await this.refundEnrollment.execute({
      userId: user.sub,
      courseId: this.parseCourseId(courseId),
    });
    return {
      success: true,
      error: null,
      data: this.toDto(entity),
    };
  }

  @Get(':courseId/enroll/me')
  @ApiOperation({ summary: 'Get my enrollment for a course' })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({ type: EnrollmentApiResponseDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Enrollment not found.', type: ApiBaseErrorDto })
  async getMine(
    @Param('courseId') courseId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<EnrollmentApiResponseDto> {
    const entity = await this.getMyEnrollment.execute({
      userId: user.sub,
      courseId: this.parseCourseId(courseId),
    });
    return {
      success: true,
      error: null,
      data: this.toDto(entity),
    };
  }

  private parseCourseId(value: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException('courseId must be a numeric string');
    }
    return BigInt(value);
  }

  private toDto(entity: {
    id: string | null;
    userId: string;
    courseId: bigint;
    status: string;
    activatedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): EnrollmentResponseDataDto {
    return {
      id: entity.id ?? '',
      userId: entity.userId,
      courseId: entity.courseId.toString(),
      status: entity.status,
      activatedAt: entity.activatedAt?.toISOString() ?? null,
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
    };
  }
}
