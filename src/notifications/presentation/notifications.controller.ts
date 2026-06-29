import {
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import { PrismaService } from '../../prisma/prisma.service';

class NotificationDto {
  id!: string;
  type!: string;
  title!: string;
  body!: string;
  data!: Record<string, unknown> | null;
  isRead!: boolean;
  createdAt!: string;
}

class NotificationListResponseDto {
  items!: NotificationDto[];
  nextCursor!: string | null;
  totalUnread!: number;
}

@ApiTags('Notifications')
@ApiBearerAuth('bearer')
@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'List my notifications (cursor paginated)' })
  @ApiQuery({ name: 'cursor', required: false, description: 'Opaque pagination cursor' })
  @ApiQuery({ name: 'limit', required: false, description: 'Page size (default 20, max 50)' })
  @ApiOkResponse({ type: NotificationListResponseDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  async list(
    @CurrentUser() user: { sub: string },
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ): Promise<NotificationListResponseDto> {
    const pageSize = Math.min(50, Math.max(1, Number(limit) || 20));

    let createdAtFilter: Date | undefined;
    let idFilter: string | undefined;

    if (cursor) {
      const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
      const sep = decoded.lastIndexOf('|');
      if (sep > 0) {
        createdAtFilter = new Date(decoded.slice(0, sep));
        idFilter = decoded.slice(sep + 1);
      }
    }

    const rows = await this.prisma.notification.findMany({
      where: { userId: user.sub },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: pageSize + 1,
      ...(createdAtFilter && idFilter
        ? {
            cursor: { id: idFilter },
            skip: 1,
          }
        : {}),
    });

    const hasMore = rows.length > pageSize;
    const items = rows.slice(0, pageSize);

    let nextCursor: string | null = null;
    if (hasMore) {
      const last = items[items.length - 1];
      nextCursor = Buffer.from(
        `${last.createdAt.toISOString()}|${last.id}`,
        'utf8',
      ).toString('base64url');
    }

    const totalUnread = await this.prisma.notification.count({
      where: { userId: user.sub, isRead: false },
    });

    return {
      items: items.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        body: r.body,
        data: r.data as Record<string, unknown> | null,
        isRead: r.isRead,
        createdAt: r.createdAt.toISOString(),
      })),
      nextCursor,
      totalUnread,
    };
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  @ApiParam({ name: 'id', description: 'Notification ID' })
  @ApiOkResponse({ description: 'Marked as read.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  async markRead(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
  ): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id, userId: user.sub },
      data: { isRead: true },
    });
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all my notifications as read' })
  @ApiOkResponse({ description: 'All marked as read.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  async markAllRead(@CurrentUser() user: { sub: string }): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId: user.sub, isRead: false },
      data: { isRead: true },
    });
  }
}
