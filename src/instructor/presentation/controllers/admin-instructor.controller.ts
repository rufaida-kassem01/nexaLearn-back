import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiForbiddenResponse,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';

import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { AdminRoleGuard } from '../guards/admin-role.guard';
import { ApproveInstructorApplicationUseCase } from '../../application/use-cases/approve-instructor-application.use-case';
import { RejectInstructorApplicationUseCase } from '../../application/use-cases/reject-instructor-application.use-case';
import { INSTRUCTOR_APPLICATION_REPOSITORY } from '../../domain/repositories/instructor-application.repository';
import type { InstructorApplicationRepository } from '../../domain/repositories/instructor-application.repository';
import { PrismaService } from '../../../prisma/prisma.service';

@ApiTags('Admin / Instructor')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminRoleGuard)
@Controller('admin/instructor-applications')
export class AdminInstructorController {
  constructor(
    @Inject(INSTRUCTOR_APPLICATION_REPOSITORY)
    private readonly apps: InstructorApplicationRepository,
    private readonly approveUseCase: ApproveInstructorApplicationUseCase,
    private readonly rejectUseCase: RejectInstructorApplicationUseCase,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List instructor applications by status' })
  @ApiOkResponse({ description: 'Applications list.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Not an admin.' })
  @ApiQuery({ name: 'status', required: false })
  async listApplications(
    @Query('status') status?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    const statusFilter = status ?? 'PENDING';
    const take = (limit ? Number(limit) : 20) + 1;

    const rows = await this.prisma.instructorApplication.findMany({
      where: { status: statusFilter as any },
      take,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      orderBy: { submittedAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            profilePictureUrl: true,
          },
        },
      },
    });

    return { applications: rows };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve instructor application' })
  @ApiOkResponse({ description: 'Application approved.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Not an admin.' })
  @ApiParam({ name: 'id' })
  async approve(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
  ) {
    await this.approveUseCase.execute({
      applicationId: id,
      reviewedBy: user.sub,
    });
    return { status: 'approved' };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject instructor application' })
  @ApiOkResponse({ description: 'Application rejected.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Not an admin.' })
  @ApiParam({ name: 'id' })
  async reject(
    @Param('id') id: string,
    @Body() body: { reason: string },
    @CurrentUser() user: { sub: string },
  ) {
    await this.rejectUseCase.execute({
      applicationId: id,
      reviewedBy: user.sub,
      rejectionReason: body.reason,
    });
    return { status: 'rejected' };
  }
}
