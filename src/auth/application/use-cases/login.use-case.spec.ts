import { LoginUseCase } from './login.use-case';
import { InvalidCredentialsError } from '../../domain/exceptions/auth.exceptions';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

describe(LoginUseCase.name, () => {
  it('throws for unknown email', async () => {
    const useCase = new LoginUseCase(
      {
        findByEmail: async () => null,
        findByUsername: async () => null,
        findById: async () => null,
        create: async () => {
          throw new Error('n/a');
        },
        getRoleNames: async () => [],
        touchSuccessfulLogin: async () => {},
        registerFailedPasswordAttempt: async () => {},
        appendLoginHistory: async () => {},
        markVerified: async () => {},
        updatePassword: async () => {},
      },
      {
        create: async () => {
          throw new Error('n/a');
        },
        findById: async () => null,
        updateRefreshTokenHash: async () => {},
        revokeSession: async () => {},
        revokeAllForUser: async () => {},
      },
      { hash: async () => 'x', verify: async () => true },
      {
        registerSession: async () => {},
        getSessionStatus: async () => null,
        rotateRefreshToken: async () => {},
        revokeSession: async () => {},
        revokeAllSessionsForUser: async () => {},
        invalidateAccessForUser: async () => {},
        getAccessInvalidBeforeMs: async () => null,
      },
      new JwtService({}),
      new ConfigService({ JWT_ACCESS_SECRET: 'a', JWT_REFRESH_SECRET: 'b' }),
      { record: () => {} },
    );

    await expect(
      useCase.execute({ email: 'a@b.com', password: 'password123' }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
});
