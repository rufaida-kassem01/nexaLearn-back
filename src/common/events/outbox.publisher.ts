import { Injectable, Logger } from '@nestjs/common';
import { OutboxStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PayloadSerializer } from './payload-serializer';

type JsonRecord = Record<string, unknown>;

@Injectable()
export class OutboxPublisher {
  private readonly logger = new Logger(OutboxPublisher.name);

  constructor(private readonly prisma: PrismaService) {}

  async publish(
    tx: Prisma.TransactionClient,
    event: { id: string; eventName: string; [key: string]: unknown },
  ): Promise<void> {
    await this.publishMany([event], tx);
  }

  async publishMany(
    events: Array<{ id: string; eventName: string; [key: string]: unknown }>,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    if (events.length === 0) return;

    const db = tx ?? this.prisma;

    const validatedEvents = events.map((event) => {
      const payload = this.toJson(event);
      this.logger.debug(
        `Publishing event ${event.eventName} (id: ${event.id}) with payload size: ${JSON.stringify(payload).length} bytes`,
      );
      return {
        id: event.id,
        eventName: event.eventName,
        payload,
        status: OutboxStatus.PENDING,
        retries: 0,
      };
    });

    await db.outboxEvent.createMany({
      data: validatedEvents,
      skipDuplicates: true,
    });
  }

  private toJson(input: JsonRecord): Prisma.InputJsonValue {
    const serialized = PayloadSerializer.serialize(input);
    return JSON.parse(JSON.stringify(serialized)) as Prisma.InputJsonValue;
  }
}
