import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import { PrismaService } from '../../prisma/prisma.service';

class AdminDashboardDto {
  totalCourses!: number;
  totalUsers!: number;
  totalInstructors!: number;
  totalRevenue!: number;
}

@ApiTags('Admin Dashboard')
@ApiBearerAuth('bearer')
@UseGuards(JwtAuthGuard)
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'Admin dashboard stats',
    description: 'Requires ADMIN role. Returns aggregate counts.',
  })
  @ApiOkResponse({ type: AdminDashboardDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Forbidden — not an admin.', type: ApiBaseErrorDto })
  async getDashboard(
    @CurrentUser() user: { sub: string; roles?: string[] },
  ): Promise<AdminDashboardDto> {
    const roles = (user.roles || []).map((r) => r.toUpperCase());
    if (!roles.includes('ADMIN')) {
      throw new (await import('@nestjs/common')).ForbiddenException('Admin access required.');
    }

    const [totalCourses, totalUsers, totalInstructors, revenueAgg] = await Promise.all([
      this.prisma.course.count({ where: { isDeleted: false } }),
      this.prisma.user.count({ where: { isDeleted: false } }),
      this.prisma.userRole.count({
        where: {
          role: { name: 'INSTRUCTOR' },
          user: { isDeleted: false },
        },
      }),
      this.prisma.transaction.aggregate({
        where: { type: 'CHARGE' },
        _sum: { amount: true },
      }),
    ]);

    return {
      totalCourses,
      totalUsers,
      totalInstructors,
      totalRevenue: Number(revenueAgg._sum.amount ?? 0),
    };
  }
}
