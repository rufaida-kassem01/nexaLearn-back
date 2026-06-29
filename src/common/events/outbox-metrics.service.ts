import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Lightweight metrics collection for outbox processing.
 * No Prometheus dependency - just internal tracking.
 */
@Injectable()
export class OutboxMetricsService {
  private readonly logger = new Logger(OutboxMetricsService.name);

  private metrics = {
    totalProcessed: 0,
    totalFailed: 0,
    totalRetries: 0,
    lastProcessedAt: new Date(),
  };

  constructor(private readonly prisma: PrismaService) {}

  recordProcessed(): void {
    this.metrics.totalProcessed++;
    this.metrics.lastProcessedAt = new Date();
  }

  recordFailed(): void {
    this.metrics.totalFailed++;
  }

  recordRetry(): void {
    this.metrics.totalRetries++;
  }

  async getHealthStatus(): Promise<{
    totalProcessed: number;
    totalFailed: number;
    totalRetries: number;
    pendingCount: number;
    failedCount: number;
    oldestPendingAge: number | null;
    lastProcessedAt: Date;
  }> {
    const pending = await this.prisma.outboxEvent.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 1,
      select: { createdAt: true },
    });

    const failed = await this.prisma.outboxEvent.findMany({
      where: { status: 'FAILED' },
      select: { id: true },
    });

    const oldestPending = pending[0];
    const oldestPendingAge = oldestPending
      ? Math.floor((Date.now() - oldestPending.createdAt.getTime()) / 1000)
      : null;

    return {
      totalProcessed: this.metrics.totalProcessed,
      totalFailed: this.metrics.totalFailed,
      totalRetries: this.metrics.totalRetries,
      pendingCount: pending.length,
      failedCount: failed.length,
      oldestPendingAge,
      lastProcessedAt: this.metrics.lastProcessedAt,
    };
  }

  async reportMetrics(): Promise<void> {
    const health = await this.getHealthStatus();
    const warningLevel = health.pendingCount > 1000 || health.oldestPendingAge! > 300;
    const logLevel = warningLevel ? 'warn' : 'debug';

    this.logger[logLevel]('Outbox Metrics', {
      processed: health.totalProcessed,
      failed: health.totalFailed,
      retries: health.totalRetries,
      pending: health.pendingCount,
      failedEvents: health.failedCount,
      oldestPendingAgeSec: health.oldestPendingAge,
      lastProcessedAt: health.lastProcessedAt.toISOString(),
    });
  }
}
