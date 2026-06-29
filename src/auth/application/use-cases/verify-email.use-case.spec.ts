import { UnauthorizedException } from '@nestjs/common';
import { hashToken } from '../services/token-generation.service';
import { VerifyEmailUseCase } from './verify-email.use-case';

const VALID_TOKEN = 'a'.repeat(64);
const TOKEN_HASH = hashToken(VALID_TOKEN);
const NOW = new Date('2026-06-01T12:00:00.000Z');
const FUTURE = new Date('2026-07-01T12:00:00.000Z');

jest.useFakeTimers({ now: NOW });

function makeTokenRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'token-1',
    userId: 'user-1',
    tokenHash: TOKEN_HASH,
    expiresAt: FUTURE,
    consumedAt: null,
    createdAt: NOW,
    ...overrides,
  };
}

function makeUserRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: 'user-1',
    email: 'user@example.com',
    username: 'testuser',
    isDeleted: false,
    isVerified: false,
    isActive: true,
    passwordHash: 'hash',
    failedLoginAttempts: 0,
    lockedUntil: null,
    firstName: null,
    lastName: null,
    createdAt: NOW,
    updatedAt: NOW,
    lastLoginAt: null,
    ...overrides,
  };
}

describe(VerifyEmailUseCase.name, () => {
  let tokenRepo: {
    runInTransaction: jest.Mock;
    findByHash: jest.Mock;
    markConsumed: jest.Mock;
  };
  let users: { findById: jest.Mock; markVerified: jest.Mock };
  let email: { sendWelcomeEmail: jest.Mock };
  let outboxPublisher: { publish: jest.Mock };
  let audit: { record: jest.Mock };
  let useCase: VerifyEmailUseCase;

  beforeEach(() => {
    const mockTx = {};
    tokenRepo = {
      runInTransaction: jest.fn((work: any) => work(mockTx)),
      findByHash: jest.fn(),
      markConsumed: jest.fn(),
    };
    users = {
      findById: jest.fn(),
      markVerified: jest.fn(),
    };
    email = { sendWelcomeEmail: jest.fn().mockResolvedValue(undefined) };
    outboxPublisher = { publish: jest.fn() };
    audit = { record: jest.fn() };
    useCase = new VerifyEmailUseCase(
      tokenRepo as any,
      users as any,
      email as any,
      outboxPublisher as any,
      audit as any,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('marks user as verified and consumes token on valid token', async () => {
    const tokenRec = makeTokenRecord();
    const userRec = makeUserRecord();
    tokenRepo.findByHash.mockResolvedValue(tokenRec);
    users.findById.mockResolvedValue(userRec);

    const result = await useCase.execute({ token: VALID_TOKEN });

    expect(tokenRepo.findByHash).toHaveBeenCalledWith(TOKEN_HASH, {});
    expect(users.findById).toHaveBeenCalledWith(tokenRec.userId);
    expect(tokenRepo.markConsumed).toHaveBeenCalledWith(tokenRec.id, NOW, {});
    expect(users.markVerified).toHaveBeenCalledWith(tokenRec.userId, {});
    expect(outboxPublisher.publish).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ eventName: 'UserEmailVerified' }),
    );
    expect(email.sendWelcomeEmail).toHaveBeenCalledWith(
      userRec.email,
      userRec.username,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'user.email.verified' }),
    );
    expect(result).toEqual({ verified: true });
  });

  it('throws UnauthorizedException for expired token', async () => {
    tokenRepo.findByHash.mockResolvedValue(
      makeTokenRecord({ expiresAt: new Date('2026-01-01T00:00:00.000Z') }),
    );

    await expect(
      useCase.execute({ token: VALID_TOKEN }),
    ).rejects.toThrow(UnauthorizedException);

    expect(tokenRepo.markConsumed).not.toHaveBeenCalled();
    expect(users.markVerified).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
    expect(email.sendWelcomeEmail).not.toHaveBeenCalled();
  });

  it('throws UnauthorizedException for already consumed token', async () => {
    tokenRepo.findByHash.mockResolvedValue(makeTokenRecord({ consumedAt: NOW }));

    await expect(
      useCase.execute({ token: VALID_TOKEN }),
    ).rejects.toThrow(UnauthorizedException);

    expect(tokenRepo.markConsumed).not.toHaveBeenCalled();
    expect(users.markVerified).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
    expect(email.sendWelcomeEmail).not.toHaveBeenCalled();
  });

  it('throws UnauthorizedException for non-existent token', async () => {
    tokenRepo.findByHash.mockResolvedValue(null);

    await expect(
      useCase.execute({ token: VALID_TOKEN }),
    ).rejects.toThrow(UnauthorizedException);

    expect(tokenRepo.findByHash).toHaveBeenCalled();
    expect(tokenRepo.markConsumed).not.toHaveBeenCalled();
    expect(users.markVerified).not.toHaveBeenCalled();
    expect(email.sendWelcomeEmail).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
  });
});
