import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import { PrismaService } from '../../../prisma/prisma.service';
import { EnrollmentStatus } from '../../domain/enrollment-status';
import { CreateAndActivatePaidEnrollmentUseCase } from './create-and-activate-paid-enrollment.use-case';

jest.mock('../../../projections/projection-ledger', () => ({
  tryBeginProjectionEvent: jest.fn(),
}));

const mockedTryBeginProjectionEvent = jest.mocked(tryBeginProjectionEvent);

const now = new Date('2026-01-01T00:00:00.000Z');
const paidAt = new Date('2026-01-02T00:00:00.000Z');

const makeEnrollmentRow = (
  overrides: Partial<{
    id: string;
    userId: string;
    courseId: bigint;
    status: EnrollmentStatus;
    activatedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }> = {},
) => ({
  id: 'enrollment-1',
  userId: 'user-1',
  courseId: 101n,
  status: EnrollmentStatus.PENDING,
  activatedAt: null,
  createdAt: now,
  updatedAt: now,
  ...overrides,
});

const makeTx = () => ({
  enrollment: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  enrollmentAuditLog: {
    create: jest.fn(),
  },
  courseProgressSnapshot: {
    upsert: jest.fn(),
  },
});

describe('CreateAndActivatePaidEnrollmentUseCase', () => {
  let prisma: jest.Mocked<Pick<PrismaService, '$transaction'>>;
  let outboxPublisher: jest.Mocked<Pick<OutboxPublisher, 'publish'>>;
  let tx: ReturnType<typeof makeTx>;
  let useCase: CreateAndActivatePaidEnrollmentUseCase;

  beforeEach(() => {
    tx = makeTx();
    prisma = {
      $transaction: jest.fn((work) => work(tx as any)),
    };
    outboxPublisher = {
      publish: jest.fn(),
    };
    mockedTryBeginProjectionEvent.mockResolvedValue(true);
    useCase = new CreateAndActivatePaidEnrollmentUseCase(
      prisma as unknown as PrismaService,
      outboxPublisher as unknown as OutboxPublisher,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('creates PENDING, activates it, and returns ACTIVE when no enrollment exists', async () => {
    // Arrange
    const created = makeEnrollmentRow({ id: 'created-enrollment' });
    const activated = makeEnrollmentRow({
      id: 'created-enrollment',
      status: EnrollmentStatus.ACTIVE,
      activatedAt: paidAt,
      updatedAt: paidAt,
    });
    tx.enrollment.findUnique.mockResolvedValue(null);
    tx.enrollment.create.mockResolvedValue(created);
    tx.enrollment.update.mockResolvedValue(activated);

    // Act
    const result = await useCase.execute({
      eventId: 'evt-paid-1',
      userId: 'user-1',
      courseId: 101n,
      paidAt,
    });

    // Assert
    expect(tx.enrollment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        courseId: 101n,
        status: EnrollmentStatus.PENDING,
      }),
    });
    expect(tx.enrollment.update).toHaveBeenCalledWith({
      where: { id: 'created-enrollment' },
      data: {
        status: EnrollmentStatus.ACTIVE,
        activatedAt: paidAt,
      },
    });
    expect(result?.status).toBe(EnrollmentStatus.ACTIVE);
    expect(result?.activatedAt).toBe(paidAt);
  });

  it('returns an existing ACTIVE enrollment without mutation', async () => {
    // Arrange
    const existing = makeEnrollmentRow({
      status: EnrollmentStatus.ACTIVE,
      activatedAt: paidAt,
    });
    tx.enrollment.findUnique.mockResolvedValue(existing);

    // Act
    const result = await useCase.execute({
      eventId: 'evt-paid-2',
      userId: 'user-1',
      courseId: 101n,
      paidAt,
    });

    // Assert
    expect(result?.id).toBe(existing.id);
    expect(result?.status).toBe(EnrollmentStatus.ACTIVE);
    expect(tx.enrollment.create).not.toHaveBeenCalled();
    expect(tx.enrollment.update).not.toHaveBeenCalled();
    expect(tx.enrollmentAuditLog.create).not.toHaveBeenCalled();
    expect(tx.courseProgressSnapshot.upsert).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
  });

  it('activates an existing PENDING enrollment and returns ACTIVE', async () => {
    // Arrange
    const existing = makeEnrollmentRow({
      id: 'pending-enrollment',
      status: EnrollmentStatus.PENDING,
    });
    const activated = makeEnrollmentRow({
      id: 'pending-enrollment',
      status: EnrollmentStatus.ACTIVE,
      activatedAt: paidAt,
      updatedAt: paidAt,
    });
    tx.enrollment.findUnique.mockResolvedValue(existing);
    tx.enrollment.update.mockResolvedValue(activated);

    // Act
    const result = await useCase.execute({
      eventId: 'evt-paid-3',
      userId: 'user-1',
      courseId: 101n,
      paidAt,
      performedBy: 'stripe-webhook',
    });

    // Assert
    expect(tx.enrollment.create).not.toHaveBeenCalled();
    expect(tx.enrollment.update).toHaveBeenCalledWith({
      where: { id: 'pending-enrollment' },
      data: {
        status: EnrollmentStatus.ACTIVE,
        activatedAt: paidAt,
      },
    });
    expect(result?.status).toBe(EnrollmentStatus.ACTIVE);
    expect(result?.activatedAt).toBe(paidAt);
  });

  it('uses ProjectionEventLedger inside the Prisma transaction', async () => {
    // Arrange
    const existing = makeEnrollmentRow({
      status: EnrollmentStatus.ACTIVE,
      activatedAt: paidAt,
    });
    tx.enrollment.findUnique.mockResolvedValue(existing);

    // Act
    await useCase.execute({
      eventId: 'evt-paid-ledger',
      userId: 'user-1',
      courseId: 101n,
      paidAt,
    });

    // Assert
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockedTryBeginProjectionEvent).toHaveBeenCalledWith({
      tx,
      eventId: 'evt-paid-ledger',
      handlerName: CreateAndActivatePaidEnrollmentUseCase.name,
    });
  });

  it('publishes EnrollmentActivated to the outbox in the same transaction', async () => {
    // Arrange
    const activated = makeEnrollmentRow({
      status: EnrollmentStatus.ACTIVE,
      activatedAt: paidAt,
      updatedAt: paidAt,
    });
    tx.enrollment.findUnique.mockResolvedValue(null);
    tx.enrollment.create.mockResolvedValue(makeEnrollmentRow());
    tx.enrollment.update.mockResolvedValue(activated);

    // Act
    await useCase.execute({
      eventId: 'evt-paid-outbox',
      userId: 'user-1',
      courseId: 101n,
      paidAt,
    });

    // Assert
    expect(outboxPublisher.publish).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventName: 'EnrollmentActivated',
        payload: {
          enrollmentId: activated.id,
          userId: activated.userId,
          courseId: activated.courseId.toString(),
          activatedAt: paidAt.toISOString(),
          source: 'payment',
        },
      }),
    );
  });
});
