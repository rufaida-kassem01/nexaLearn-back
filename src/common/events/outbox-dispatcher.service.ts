import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OutboxStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EventEnvelope } from './event-handler.interface';
import { EventRegistry } from './event-registry';
import { OutboxMetricsService } from './outbox-metrics.service';
import { ConfigService } from '@nestjs/config';

const POLL_INTERVAL_MS = 2000;
const BATCH_SIZE = 50;
const MAX_RETRIES = 5;

@Injectable()
export class OutboxDispatcherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxDispatcherService.name);
  private timer?: NodeJS.Timeout;
  private processing = false;
  private baseDelayMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: EventRegistry,
    private readonly metrics: OutboxMetricsService,
    private readonly config: ConfigService,
  ) {
    this.baseDelayMs = Number(this.config.get<number>('OUTBOX_BASE_DELAY_MS') ?? 1000);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, POLL_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    const startedAt = Date.now();
    try {
      const rows = await this.lockPendingBatch();
      this.logger.debug({ batchSize: rows.length, action: 'locked_batch' });
      for (const row of rows) {
        await this.processEvent(row);
      }
      const tookMs = Date.now() - startedAt;
      this.logger.debug({ action: 'tick_complete', batchSize: rows.length, tookMs });
    } finally {
      this.processing = false;
    }
  }

  private async lockPendingBatch(): Promise<
    Array<{ id: string; eventName: string; payload: unknown; retries: number }>
  > {
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        Array<{ id: string; eventName: string; payload: unknown; retries: number }>
      >`
        SELECT id, event_name AS "eventName", payload, retries
        FROM "outbox_events"
        WHERE status = 'PENDING'
          AND available_at <= NOW()
        ORDER BY created_at ASC
        LIMIT ${BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      `;

      if (rows.length === 0) return rows;

      // Strict transition: PENDING -> PROCESSING
      await tx.outboxEvent.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { status: OutboxStatus.PROCESSING },
      });

      return rows;
    });
  }

  private async processEvent(row: {
    id: string;
    eventName: string;
    payload: unknown;
    retries: number;
  }): Promise<void> {
    const start = Date.now();
    // idempotency check MUST be first
    const alreadyProcessed = await this.prisma.processedEvent.findUnique({
      where: { eventId: row.id },
    });
    if (alreadyProcessed) {
      // ensure status ends up PROCESSED
      await this.prisma.outboxEvent.update({
        where: { id: row.id },
        data: { status: OutboxStatus.PROCESSED, processedAt: new Date() },
      });
      this.metrics.recordProcessed();
      this.logger.debug({ eventId: row.id, eventName: row.eventName, status: 'already_processed' });
      return;
    }

    const event = this.toEnvelope(row.payload, row.eventName, row.id);
    this.logger.log({ eventId: row.id, eventName: row.eventName, status: 'processing_start' });

    try {
      const handlers = this.registry.getHandlers(row.eventName);
      for (const handler of handlers) {
        await handler.handle(event);
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.processedEvent.create({ data: { eventId: row.id } });
        await tx.outboxEvent.update({
          where: { id: row.id },
          data: { status: OutboxStatus.PROCESSED, processedAt: new Date() },
        });
      });

      const took = Date.now() - start;
      this.metrics.recordProcessed();
      this.logger.log({ eventId: row.id, eventName: row.eventName, status: 'processed', tookMs: took });
    } catch (error) {
      const retries = row.retries + 1;
      const delayMs = Math.pow(2, retries) * this.baseDelayMs;
      const failed = retries >= MAX_RETRIES;
      const updateData: { retries: number; status: OutboxStatus; availableAt?: Date } = {
        retries,
        status: failed ? OutboxStatus.FAILED : OutboxStatus.PENDING,
      };
      if (!failed) {
        updateData.availableAt = new Date(Date.now() + delayMs);
      }

      await this.prisma.outboxEvent.update({
        where: { id: row.id },
        data: updateData,
      });

      // metrics and structured logging
      if (failed) this.metrics.recordFailed();
      else this.metrics.recordRetry();

      this.logger.error({
        eventId: row.id,
        eventName: row.eventName,
        status: failed ? 'failed' : 'retry_scheduled',
        retries,
        delayMs: failed ? 0 : delayMs,
        error: (error as Error).message,
      });
    }
  }

  private toEnvelope(payload: unknown, eventName: string, id: string): EventEnvelope {
    const data = (payload ?? {}) as Record<string, unknown>;
    const normalizedId =
      typeof data.id === 'string'
        ? data.id
        : typeof data.id === 'number' || typeof data.id === 'bigint'
        ? String(data.id)
        : id;
    const normalizedEventName =
      typeof data.eventName === 'string' ? data.eventName : eventName;
    const normalizedOccurredAt =
      typeof data.occurredAt === 'string'
        ? data.occurredAt
        : new Date().toISOString();
    const normalizedEntityId =
      typeof data.entityId === 'string'
        ? data.entityId
        : typeof data.entityId === 'number' || typeof data.entityId === 'bigint'
        ? String(data.entityId)
        : undefined;

    const envelope: EventEnvelope = {
      ...data,
      id: normalizedId,
      eventName: normalizedEventName,
      occurredAt: normalizedOccurredAt,
    };

    if (normalizedEntityId) {
      envelope.entityId = normalizedEntityId;
    }

    return envelope;
  }
}
