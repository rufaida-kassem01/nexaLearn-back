import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OutboxMetricsService } from '../common/events/outbox-metrics.service';

@ApiTags('Internal')
@Controller('internal')
export class InternalController {
  constructor(@Inject(OutboxMetricsService) private readonly metrics: OutboxMetricsService) {}

  @Get('outbox/metrics')
  @ApiOperation({
    summary: 'Outbox health metrics',
    description: 'Returns internal outbox processing metrics. For monitoring/debugging only.',
  })
  @ApiOkResponse({
    schema: {
      example: {
        success: true,
        data: {
          totalProcessed: 1250,
          totalFailed: 3,
          totalRetries: 42,
          pendingCount: 5,
          failedCount: 1,
          oldestPendingAge: 125,
          lastProcessedAt: '2026-05-05T12:34:56.000Z',
        },
        error: null,
      },
    },
  })
  async getOutboxMetrics() {
    const health = await this.metrics.getHealthStatus();
    return {
      success: true,
      data: {
        totalProcessed: health.totalProcessed,
        totalFailed: health.totalFailed,
        totalRetries: health.totalRetries,
        pendingCount: health.pendingCount,
        failedCount: health.failedCount,
        oldestPendingAge: health.oldestPendingAge,
        lastProcessedAt: health.lastProcessedAt.toISOString(),
      },
      error: null,
    };
  }
}
