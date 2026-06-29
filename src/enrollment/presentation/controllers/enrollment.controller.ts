import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { EnrollInFreeCourseUseCase } from '../../application/use-cases/enroll-in-free-course.use-case';
import { CancelEnrollmentUseCase } from '../../application/use-cases/cancel-enrollment.use-case';
import { CheckEnrollmentAccessUseCase } from '../../application/use-cases/check-enrollment-access.use-case';
import { ListMyEnrollmentsUseCase } from '../../application/use-cases/list-my-enrollments.use-case';
import { EnrollmentResponseDto } from '../../application/dtos/enrollment-response.dto';
import { EnrollRequestDto } from '../dtos/enroll-request.dto';
import { CancelEnrollmentDto } from '../dtos/cancel-enrollment.dto';

@Controller()
export class EnrollmentController {
  constructor(
    private readonly enrollInFreeCourseUseCase: EnrollInFreeCourseUseCase,
    private readonly cancelEnrollmentUseCase: CancelEnrollmentUseCase,
    private readonly checkEnrollmentAccessUseCase: CheckEnrollmentAccessUseCase,
    private readonly listMyEnrollmentsUseCase: ListMyEnrollmentsUseCase,
  ) {}

  @Post('courses/:courseId/enroll')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  async enrollInFreeCourse(
    @Param('courseId') courseIdParam: string,
    @Body() body: EnrollRequestDto,
    @Req() request: { user: { sub: string } },
  ): Promise<{ data: EnrollmentResponseDto; statusCode: number }> {
    const userId = request.user.sub;
    const courseId = BigInt(courseIdParam);
    const enrollment = await this.enrollInFreeCourseUseCase.execute({
      userId,
      courseId,
      idempotencyKey: body.idempotencyKey,
    });
    return {
      data: EnrollmentResponseDto.fromEntity(enrollment),
      statusCode: HttpStatus.CREATED,
    };
  }

  @Get('courses/:courseId/enrollment')
  @UseGuards(JwtAuthGuard)
  async checkEnrollment(
    @Param('courseId') courseIdParam: string,
    @Req() request: { user: { sub: string } },
  ): Promise<{ data: { enrolled: boolean }; statusCode: number }> {
    const userId = request.user.sub;
    const courseId = BigInt(courseIdParam);
    const enrolled = await this.checkEnrollmentAccessUseCase.execute({
      userId,
      courseId,
    });
    return {
      data: { enrolled },
      statusCode: HttpStatus.OK,
    };
  }

  @Get('enrollments')
  @UseGuards(JwtAuthGuard)
  async listMyEnrollments(
    @Req() request: { user: { sub: string } },
  ): Promise<{ data: EnrollmentResponseDto[]; statusCode: number }> {
    const enrollments = await this.listMyEnrollmentsUseCase.execute({
      userId: request.user.sub,
    });
    return {
      data: enrollments.map((item) => EnrollmentResponseDto.fromEntity(item)),
      statusCode: HttpStatus.OK,
    };
  }

  @Delete('enrollments/:enrollmentId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async cancelEnrollment(
    @Param('enrollmentId') enrollmentId: string,
    @Body() body: CancelEnrollmentDto,
    @Req() request: { user: { sub: string } },
  ): Promise<{ data: EnrollmentResponseDto; statusCode: number }> {
    const enrollment = await this.cancelEnrollmentUseCase.execute({
      enrollmentId,
      userId: request.user.sub,
      reason: body.reason,
    });
    return {
      data: EnrollmentResponseDto.fromEntity(enrollment),
      statusCode: HttpStatus.OK,
    };
  }
}
