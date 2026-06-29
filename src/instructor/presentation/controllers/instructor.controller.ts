import { Controller, Get, HttpCode, HttpException, HttpStatus, Inject, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
} from '@nestjs/swagger';

import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { SubmitInstructorApplicationUseCase } from '../../application/use-cases/submit-instructor-application.use-case';
import { INSTRUCTOR_APPLICATION_REPOSITORY } from '../../domain/repositories/instructor-application.repository';
import type { InstructorApplicationRepository } from '../../domain/repositories/instructor-application.repository';
import { InstructorRoleGuard } from '../guards/instructor-role.guard';
import { InstructorApplicationAlreadyExistsException } from '../../domain/exceptions/instructor.exceptions';
import { UserAlreadyInstructorException } from '../../domain/exceptions/instructor.exceptions';

@ApiTags('Instructor')
@ApiBearerAuth()
@Controller('instructor')
export class InstructorController {
  constructor(
    private readonly submitApp: SubmitInstructorApplicationUseCase,
    @Inject(INSTRUCTOR_APPLICATION_REPOSITORY)
    private readonly apps: InstructorApplicationRepository,
  ) {}

  @Post('apply')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit instructor application' })
  @ApiCreatedResponse({ description: 'Application submitted.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Already an instructor or pending application exists.' })
  async apply(@CurrentUser() user: { sub: string }) {
    try {
      return await this.submitApp.execute({ userId: user.sub });
    } catch (e) {
      if (e instanceof InstructorApplicationAlreadyExistsException) {
        throw new HttpException(e.message, HttpStatus.CONFLICT);
      }
      if (e instanceof UserAlreadyInstructorException) {
        throw new HttpException(e.message, HttpStatus.CONFLICT);
      }
      throw e;
    }
  }

  @Get('application/status')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get my instructor application status' })
  @ApiOkResponse({ description: 'Application status.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  async getStatus(@CurrentUser() user: { sub: string }) {
    const app = await this.apps.findByUserId(user.sub);
    if (!app) return { hasApplication: false };
    return {
      hasApplication: true,
      applicationId: app.id,
      status: app.status,
      submittedAt: app.submittedAt,
      rejectionReason: app.rejectionReason,
      reviewedAt: app.reviewedAt,
    };
  }

  @Get('courses')
  @UseGuards(JwtAuthGuard, InstructorRoleGuard)
  @ApiOperation({ summary: 'List my courses (paginated)' })
  @ApiOkResponse({ description: 'Paginated course list.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Not an instructor.' })
  async listCourses(@CurrentUser() user: { sub: string }) {
    return { courses: [] };
  }
}
