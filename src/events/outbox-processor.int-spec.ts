import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaModule } from '../prisma/prisma.module';
import { EventsModule } from './events.module';
import { EventRegistry } from '../common/events/event-registry';
import { OutboxProcessorService } from './outbox-processor.service';
import { startTestContainers, stopTestContainers } from '../../test/testcontainers.env';

describe('OutboxProcessorService (integration)', () => {
  let prisma: PrismaService;
  let registry: EventRegistry;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;

    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, EventsModule],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    registry = moduleRef.get(EventRegistry);
  });

  afterAll(async () => {
    if (enabled) {
      await prisma.$disconnect();
    }
    await stopTestContainers();
  });

  it('prevents duplicate processing with two concurrent dispatchers', async () => {
    if (!enabled) return;

    let handled = 0;
    registry.registerCallback('it.concurrent.event', async () => {
      handled += 1;
    });

    const id = `it_evt_${Date.now()}`;
    await prisma.outboxEvent.create({
      data: {
        id,
        eventName: 'it.concurrent.event',
        payload: { id, eventName: 'it.concurrent.event', occurredAt: new Date().toISOString() },
      },
    });

    const a = new OutboxProcessorService(prisma, registry);
    const b = new OutboxProcessorService(prisma, registry);
    await Promise.all([a.tick(), b.tick()]);

    const saved = await prisma.outboxEvent.findUnique({ where: { id } });
    const ledger = await prisma.processedEvent.findUnique({ where: { eventId: id } });

    expect(saved?.status).toBe('PROCESSED');
    expect(ledger?.eventId).toBe(id);
    expect(handled).toBe(1);
  });
});
