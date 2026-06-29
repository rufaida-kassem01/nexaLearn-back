import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import { StreakResponseDto } from './streak.dto';

@ApiTags('Streak')
@ApiBearerAuth('bearer')
@Controller('users/me')
@UseGuards(JwtAuthGuard)
export class StreakController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('streak')
  @ApiOperation({ summary: 'Get my learning streak' })
  @ApiOkResponse({
    description: 'Current learning streak',
    type: StreakResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  async getMyStreak(@CurrentUser() user: { sub: string }) {
    const row = await this.prisma.userStreak.findUnique({ where: { userId: user.sub } });
    return {
      currentStreak: row?.currentStreak ?? 0,
      lastActiveAt: row?.lastActiveAt?.toISOString() ?? null,
    };
  }
}

