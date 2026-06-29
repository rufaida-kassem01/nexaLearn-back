import { ForbiddenException } from '@nestjs/common';

import { InstructorApplication, InstructorApplicationStatus } from '../../domain/entities/instructor-application.entity';
import { InstructorApplicationInvalidTransitionException } from '../../domain/exceptions/instructor.exceptions';
import { ApproveInstructorApplicationUseCase } from './approve-instructor-application.use-case';

const NOW = new Date('2026-06-01T12:00:00.000Z');

jest.useFakeTimers({ now: NOW });

function makePendingApp() {
  return InstructorApplication.create({
    id: 'app-1',
    userId: 'user-1',
    submittedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
  });
}

describe(ApproveInstructorApplicationUseCase.name, () => {
  let apps: { findById: jest.Mock; save: jest.Mock };
  let roleReader: { isAdmin: jest.Mock };
  let users: { findById: jest.Mock };
  let txManager: { execute: jest.Mock };
  let outboxPublisher: { publish: jest.Mock };
  let audit: { record: jest.Mock };
  let useCase: ApproveInstructorApplicationUseCase;

  let mockTx: {
    role: { findUnique: jest.Mock };
    userRole: { create: jest.Mock };
    instructorProfile: { upsert: jest.Mock };
  };

  beforeEach(() => {
    mockTx = {
      role: { findUnique: jest.fn() },
      userRole: { create: jest.fn() },
      instructorProfile: { upsert: jest.fn() },
    };
    mockTx.role.findUnique.mockResolvedValue({ id: 1, name: 'INSTRUCTOR' });
    apps = {
      findById: jest.fn(),
      save: jest.fn(),
    };
    roleReader = { isAdmin: jest.fn() };
    users = { findById: jest.fn() };
    txManager = {
      execute: jest.fn((fn: any) => fn(mockTx)),
    };
    outboxPublisher = { publish: jest.fn() };
    audit = { record: jest.fn() };
    useCase = new ApproveInstructorApplicationUseCase(
      apps as any,
      roleReader as any,
      users as any,
      txManager as any,
      outboxPublisher as any,
      audit as any,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('approves PENDING application, assigns INSTRUCTOR role, publishes event', async () => {
    const pending = makePendingApp();
    roleReader.isAdmin.mockResolvedValue(true);
    apps.findById.mockResolvedValue(pending);
    users.findById.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      username: 'testuser',
    });

    await useCase.execute({ applicationId: 'app-1', reviewedBy: 'admin-1' });

    expect(roleReader.isAdmin).toHaveBeenCalledWith('admin-1');
    expect(apps.findById).toHaveBeenCalledWith('app-1');
    expect(apps.save).toHaveBeenCalled();
    const saved = apps.save.mock.calls[0][0] as InstructorApplication;
    expect(saved.status).toBe(InstructorApplicationStatus.APPROVED);
    expect(saved.reviewedBy).toBe('admin-1');

    // verify tx was passed to save
    expect(apps.save.mock.calls[0][1]).toBe(mockTx);

    expect(txManager.execute).toHaveBeenCalled();
    expect(outboxPublisher.publish).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ eventName: 'InstructorApplicationApproved' }),
    );
    expect(audit.record).toHaveBeenCalledTimes(2);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'instructor.application.approved',
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'user.role.assigned',
        metadata: { role: 'INSTRUCTOR' },
      }),
    );
  });

  it('throws ForbiddenException when caller is not an admin', async () => {
    roleReader.isAdmin.mockResolvedValue(false);

    await expect(
      useCase.execute({ applicationId: 'app-1', reviewedBy: 'non-admin-1' }),
    ).rejects.toThrow(ForbiddenException);

    expect(apps.findById).not.toHaveBeenCalled();
    expect(apps.save).not.toHaveBeenCalled();
    expect(txManager.execute).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
  });

  it('throws InstructorApplicationInvalidTransitionException if already APPROVED', async () => {
    const pending = makePendingApp();
    const approved = pending.approve('admin-1');
    roleReader.isAdmin.mockResolvedValue(true);
    apps.findById.mockResolvedValue(approved);
    users.findById.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      username: 'testuser',
    });

    await expect(
      useCase.execute({ applicationId: 'app-1', reviewedBy: 'admin-1' }),
    ).rejects.toThrow(InstructorApplicationInvalidTransitionException);

    expect(apps.save).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
  });

  it('is idempotent — second call with same applicationId throws on already APPROVED', async () => {
    const pending = makePendingApp();
    roleReader.isAdmin.mockResolvedValue(true);
    apps.findById.mockResolvedValue(pending);
    users.findById.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      username: 'testuser',
    });

    await useCase.execute({ applicationId: 'app-1', reviewedBy: 'admin-1' });

    const approvedApp = apps.save.mock.calls[0][0] as InstructorApplication;
    apps.findById.mockResolvedValue(approvedApp);

    await expect(
      useCase.execute({ applicationId: 'app-1', reviewedBy: 'admin-1' }),
    ).rejects.toThrow(InstructorApplicationInvalidTransitionException);

    expect(outboxPublisher.publish).toHaveBeenCalledTimes(1);
  });
});
