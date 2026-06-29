import { EventRegistry } from '../../../common/events/event-registry';
import { OutboxProcessorService } from '../../../events/outbox-processor.service';

const mockMetrics = {
  recordProcessed: jest.fn(),
  recordFailed: jest.fn(),
  recordRetry: jest.fn(),
};
const mockConfig = { get: jest.fn().mockReturnValue(1000) };

describe('OutboxProcessorService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('marks event as processed on successful dispatch', async () => {
    const registry = new EventRegistry();
    registry.registerCallback('courses.module.added', async () => {});
    const prisma = {
      $transaction: jest
        .fn()
        .mockImplementationOnce(async (cb: any) =>
          cb({
            $queryRaw: jest.fn().mockResolvedValue([
              {
                id: 'evt1',
                eventName: 'courses.module.added',
                payload: {
                  id: 'evt1',
                  eventName: 'courses.module.added',
                  occurredAt: new Date().toISOString(),
                },
                retries: 0,
              },
            ]),
            outboxEvent: { updateMany: jest.fn() },
          }),
        )
        .mockImplementationOnce(async (cb: any) =>
          cb({
            processedEvent: { create: jest.fn() },
            outboxEvent: { update: jest.fn() },
          }),
        ),
      processedEvent: { findUnique: jest.fn().mockResolvedValue(null) },
      outboxEvent: { update: jest.fn() },
    } as any;
    const svc = new OutboxProcessorService(prisma, registry, mockMetrics, mockConfig as any);

    await svc.tick();

    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('retries with exponential backoff on handler error', async () => {
    const registry = new EventRegistry();
    registry.registerCallback('courses.module.added', async () => {
      throw new Error('boom');
    });

    const prisma = {
      $transaction: jest.fn().mockImplementation(async (cb: any) =>
        cb({
          $queryRaw: jest.fn().mockResolvedValue([
            {
              id: 'evt2',
              eventName: 'courses.module.added',
              payload: {
                id: 'evt2',
                eventName: 'courses.module.added',
                occurredAt: new Date().toISOString(),
              },
              retries: 1,
            },
          ]),
          outboxEvent: { updateMany: jest.fn() },
        }),
      ),
      processedEvent: { findUnique: jest.fn().mockResolvedValue(null) },
      outboxEvent: { update: jest.fn() },
    } as any;
    const svc = new OutboxProcessorService(prisma, registry, mockMetrics, mockConfig as any);

    await svc.tick();

    expect(prisma.outboxEvent.update).toHaveBeenCalled();
    const updateCall = prisma.outboxEvent.update.mock.calls[0][0];
    expect(updateCall.where.id).toBe('evt2');
    expect(updateCall.data.retries).toBe(2);
    expect(updateCall.data.status).toBe('PENDING');
    expect(updateCall.data.availableAt).toBeInstanceOf(Date);
  });

  it('does not execute handlers when event already processed', async () => {
    const handle = jest.fn();
    const registry = new EventRegistry();
    registry.registerCallback('courses.module.added', handle);
    const prisma = {
      $transaction: jest.fn().mockImplementation(async (cb: any) =>
        cb({
          $queryRaw: jest.fn().mockResolvedValue([
            {
              id: 'evt3',
              eventName: 'courses.module.added',
              payload: { id: 'evt3', eventName: 'courses.module.added', occurredAt: new Date().toISOString() },
              retries: 0,
            },
          ]),
          outboxEvent: { updateMany: jest.fn() },
        }),
      ),
      processedEvent: { findUnique: jest.fn().mockResolvedValue({ id: 'p1', eventId: 'evt3' }) },
      outboxEvent: { update: jest.fn() },
    } as any;
    const svc = new OutboxProcessorService(prisma, registry, mockMetrics, mockConfig as any);

    await svc.tick();

    expect(handle).not.toHaveBeenCalled();
    expect(prisma.outboxEvent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'evt3' },
        data: expect.objectContaining({ status: 'PROCESSED' }),
      }),
    );
  });

  it('processes a locked batch only once with two dispatchers', async () => {
    const handle = jest.fn(async () => {});
    const registry = new EventRegistry();
    registry.registerCallback('courses.module.added', handle);

    let batchTaken = false;
    const prisma = {
      $transaction: jest.fn().mockImplementation(async (cb: any) =>
        cb({
          $queryRaw: jest.fn().mockImplementation(async () => {
            if (batchTaken) return [];
            batchTaken = true;
            return [
              {
                id: 'evt4',
                eventName: 'courses.module.added',
                payload: { id: 'evt4', eventName: 'courses.module.added', occurredAt: new Date().toISOString() },
                retries: 0,
              },
            ];
          }),
          processedEvent: { create: jest.fn() },
          outboxEvent: { updateMany: jest.fn(), update: jest.fn() },
        }),
      ),
      processedEvent: { findUnique: jest.fn().mockResolvedValue(null) },
      outboxEvent: { update: jest.fn() },
    } as any;

    const a = new OutboxProcessorService(prisma, registry, mockMetrics, mockConfig as any);
    const b = new OutboxProcessorService(prisma, registry, mockMetrics, mockConfig as any);
    await Promise.all([a.tick(), b.tick()]);

    expect(handle).toHaveBeenCalledTimes(1);
  });
});
