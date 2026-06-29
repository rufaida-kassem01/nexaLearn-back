import { ConfigService } from '@nestjs/config';
import { RequestPasswordResetUseCase } from './request-password-reset.use-case';

const NOW = new Date('2026-06-01T12:00:00.000Z');

jest.useFakeTimers({ now: NOW });

describe(RequestPasswordResetUseCase.name, () => {
  let tokenRepo: {
    runInTransaction: jest.Mock;
    deleteAllNonConsumedForUser: jest.Mock;
    deleteExpiredForUser: jest.Mock;
    create: jest.Mock;
  };
  let users: { findByEmail: jest.Mock };
  let email: { sendPasswordResetEmail: jest.Mock };
  let config: ConfigService;
  let outboxPublisher: { publish: jest.Mock };
  let audit: { record: jest.Mock };
  let useCase: RequestPasswordResetUseCase;

  beforeEach(() => {
    const mockTx = {};
    tokenRepo = {
      runInTransaction: jest.fn((work: any) => work(mockTx)),
      deleteAllNonConsumedForUser: jest.fn(),
      deleteExpiredForUser: jest.fn(),
      create: jest.fn(),
    };
    users = { findByEmail: jest.fn() };
    email = { sendPasswordResetEmail: jest.fn() };
    config = new ConfigService({ APP_URL: 'http://localhost:3000' });
    outboxPublisher = { publish: jest.fn() };
    audit = { record: jest.fn() };
    useCase = new RequestPasswordResetUseCase(
      users as any,
      tokenRepo as any,
      email as any,
      config,
      outboxPublisher as any,
      audit as any,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('creates token and sends email for known email', async () => {
    users.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      username: 'testuser',
      isActive: true,
      isDeleted: false,
      isVerified: false,
      passwordHash: 'hash',
      failedLoginAttempts: 0,
      lockedUntil: null,
      firstName: null,
      lastName: null,
      createdAt: NOW,
      updatedAt: NOW,
      lastLoginAt: null,
    });
    tokenRepo.create.mockResolvedValue({ id: 'token-1' });

    const result = await useCase.execute({ email: 'user@example.com' });

    expect(users.findByEmail).toHaveBeenCalledWith('user@example.com');
    expect(tokenRepo.deleteAllNonConsumedForUser).toHaveBeenCalledWith(
      'user-1',
      {},
    );
    expect(tokenRepo.deleteExpiredForUser).toHaveBeenCalledWith('user-1', {});
    expect(tokenRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1' }),
      {},
    );
    expect(outboxPublisher.publish).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ eventName: 'PasswordResetRequested' }),
    );
    expect(email.sendPasswordResetEmail).toHaveBeenCalledWith(
      'user@example.com',
      'testuser',
      expect.stringContaining('/auth/reset-password?token='),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'user.password.reset_requested' }),
    );
    expect(result.accepted).toBe(true);
  });

  it('returns accepted silently for unknown email without calling email adapter', async () => {
    users.findByEmail.mockResolvedValue(null);

    const result = await useCase.execute({ email: 'unknown@example.com' });

    expect(users.findByEmail).toHaveBeenCalled();
    expect(tokenRepo.runInTransaction).not.toHaveBeenCalled();
    expect(email.sendPasswordResetEmail).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(result.accepted).toBe(true);
    expect(result.message).toBeTruthy();
  });
});
