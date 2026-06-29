import { UnauthorizedException } from '@nestjs/common';
import { hashToken } from '../services/token-generation.service';
import { ResetPasswordUseCase } from './reset-password.use-case';

const VALID_TOKEN = 'a'.repeat(64);
const TOKEN_HASH = hashToken(VALID_TOKEN);
const NOW = new Date('2026-06-01T12:00:00.000Z');
const FUTURE = new Date('2026-07-01T12:00:00.000Z');
const PASSWORD_HASH = '$argon2id$v=19$m=65536,t=3,p=4$hash';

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
    passwordHash: 'old-hash',
    ...overrides,
  };
}

describe(ResetPasswordUseCase.name, () => {
  let tokenRepo: {
    runInTransaction: jest.Mock;
    findByHash: jest.Mock;
    markConsumed: jest.Mock;
  };
  let users: { findById: jest.Mock; updatePassword: jest.Mock };
  let hasher: { hash: jest.Mock; verify: jest.Mock };
  let sessions: {
    create: jest.Mock;
    findById: jest.Mock;
    updateRefreshTokenHash: jest.Mock;
    revokeSession: jest.Mock;
    revokeAllForUser: jest.Mock;
  };
  let authStore: {
    registerSession: jest.Mock;
    getSessionStatus: jest.Mock;
    rotateRefreshToken: jest.Mock;
    revokeSession: jest.Mock;
    revokeAllSessionsForUser: jest.Mock;
    invalidateAccessForUser: jest.Mock;
    getAccessInvalidBeforeMs: jest.Mock;
  };
  let outboxPublisher: { publish: jest.Mock };
  let audit: { record: jest.Mock };
  let useCase: ResetPasswordUseCase;

  beforeEach(() => {
    const mockTx = {};
    tokenRepo = {
      runInTransaction: jest.fn((work: any) => work(mockTx)),
      findByHash: jest.fn(),
      markConsumed: jest.fn(),
    };
    users = {
      findById: jest.fn(),
      updatePassword: jest.fn(),
    };
    hasher = { hash: jest.fn().mockResolvedValue(PASSWORD_HASH), verify: jest.fn() };
    sessions = {
      create: jest.fn(),
      findById: jest.fn(),
      updateRefreshTokenHash: jest.fn(),
      revokeSession: jest.fn(),
      revokeAllForUser: jest.fn(),
    };
    authStore = {
      registerSession: jest.fn(),
      getSessionStatus: jest.fn(),
      rotateRefreshToken: jest.fn(),
      revokeSession: jest.fn(),
      revokeAllSessionsForUser: jest.fn(),
      invalidateAccessForUser: jest.fn(),
      getAccessInvalidBeforeMs: jest.fn(),
    };
    outboxPublisher = { publish: jest.fn() };
    audit = { record: jest.fn() };
    useCase = new ResetPasswordUseCase(
      tokenRepo as any,
      users as any,
      hasher as any,
      sessions as any,
      authStore as any,
      outboxPublisher as any,
      audit as any,
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('updates password hash, consumes token, revokes sessions for valid token', async () => {
    const tokenRec = makeTokenRecord();
    const userRec = makeUserRecord();
    tokenRepo.findByHash.mockResolvedValue(tokenRec);
    users.findById.mockResolvedValue(userRec);

    const result = await useCase.execute({
      token: VALID_TOKEN,
      password: 'newPassword123',
    });

    expect(hasher.hash).toHaveBeenCalledWith('newPassword123');
    expect(tokenRepo.findByHash).toHaveBeenCalledWith(TOKEN_HASH, {});
    expect(users.findById).toHaveBeenCalledWith(tokenRec.userId);
    expect(tokenRepo.markConsumed).toHaveBeenCalledWith(tokenRec.id, NOW, {});
    expect(users.updatePassword).toHaveBeenCalledWith(
      tokenRec.userId,
      PASSWORD_HASH,
      {},
    );
    expect(outboxPublisher.publish).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ eventName: 'UserPasswordReset' }),
    );
    expect(sessions.revokeAllForUser).toHaveBeenCalledWith('user-1', NOW);
    expect(authStore.revokeAllSessionsForUser).toHaveBeenCalledWith(
      'user-1',
      NOW.getTime(),
    );
    expect(audit.record).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ reset: true });
  });

  it('throws UnauthorizedException for expired token', async () => {
    tokenRepo.findByHash.mockResolvedValue(
      makeTokenRecord({ expiresAt: new Date('2026-01-01T00:00:00.000Z') }),
    );

    await expect(
      useCase.execute({ token: VALID_TOKEN, password: 'newPassword123' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(tokenRepo.markConsumed).not.toHaveBeenCalled();
    expect(users.updatePassword).not.toHaveBeenCalled();
    expect(sessions.revokeAllForUser).not.toHaveBeenCalled();
    expect(authStore.revokeAllSessionsForUser).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
  });

  it('throws UnauthorizedException for already consumed token', async () => {
    tokenRepo.findByHash.mockResolvedValue(makeTokenRecord({ consumedAt: NOW }));

    await expect(
      useCase.execute({ token: VALID_TOKEN, password: 'newPassword123' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(tokenRepo.markConsumed).not.toHaveBeenCalled();
    expect(users.updatePassword).not.toHaveBeenCalled();
    expect(sessions.revokeAllForUser).not.toHaveBeenCalled();
    expect(authStore.revokeAllSessionsForUser).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
  });

  it('throws UnauthorizedException for non-existent token', async () => {
    tokenRepo.findByHash.mockResolvedValue(null);

    await expect(
      useCase.execute({ token: VALID_TOKEN, password: 'newPassword123' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(tokenRepo.markConsumed).not.toHaveBeenCalled();
    expect(users.updatePassword).not.toHaveBeenCalled();
  });
});
