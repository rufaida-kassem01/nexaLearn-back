import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import { ListMyEnrollmentsUseCase } from '../application/use-cases/list-my-enrollments.use-case';
import { EnrollmentListItemDto } from './dtos/enrollment-swagger.dto';

@ApiTags('Enrollment')
@ApiBearerAuth('bearer')
@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class MeEnrollmentsController {
  constructor(private readonly listMy: ListMyEnrollmentsUseCase) {}

  @Get('enrollments')
  @ApiOperation({ summary: 'List my enrollments across courses' })
  @ApiOkResponse({ description: 'Ordered by most recently updated.', type: [EnrollmentListItemDto] })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  async list(@CurrentUser() user: { sub: string }): Promise<EnrollmentListItemDto[]> {
    const rows = await this.listMy.execute({ userId: user.sub });
    return rows.map((e) => ({
      id: e.id ?? '',
      userId: e.userId,
      courseId: e.courseId.toString(),
      status: e.status,
      activatedAt: e.activatedAt?.toISOString() ?? null,
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    }));
  }
}
