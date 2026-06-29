import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';

import { AuthController } from './presentation/controllers/auth.controller';
import { MeController } from './presentation/controllers/me.controller';
import { JwtAccessStrategy } from './presentation/strategies/jwt-access.strategy';
import { JwtAuthGuard } from './presentation/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from './presentation/guards/optional-jwt-auth.guard';

import { SignupUseCase } from './application/use-cases/signup.use-case';
import { LoginUseCase } from './application/use-cases/login.use-case';
import { RefreshUseCase } from './application/use-cases/refresh.use-case';
import { LogoutUseCase } from './application/use-cases/logout.use-case';
import { RequestPasswordResetUseCase } from './application/use-cases/request-password-reset.use-case';
import { ResetPasswordUseCase } from './application/use-cases/reset-password.use-case';
import { SendEmailVerificationUseCase } from './application/use-cases/send-email-verification.use-case';
import { VerifyEmailUseCase } from './application/use-cases/verify-email.use-case';
import { EMAIL_ADAPTER } from './application/ports/email.adapter';

import {
  USER_REPOSITORY,
  SESSION_REPOSITORY,
} from './domain/repositories/tokens';
import { EMAIL_VERIFICATION_TOKEN_REPOSITORY } from './domain/repositories/email-verification-token.repository';
import { PASSWORD_RESET_TOKEN_REPOSITORY } from './domain/repositories/password-reset-token.repository';
import { PASSWORD_HASHER } from './domain/security/tokens';
import { REDIS_AUTH_STORE } from './infrastructure/redis/tokens';

import { PrismaUserRepository } from './infrastructure/persistence/prisma/prisma-user.repository';
import { PrismaSessionRepository } from './infrastructure/persistence/prisma/prisma-session.repository';
import { PrismaEmailVerificationTokenRepository } from './infrastructure/persistence/prisma/prisma-email-verification-token.repository';
import { PrismaPasswordResetTokenRepository } from './infrastructure/persistence/prisma/prisma-password-reset-token.repository';
import { Argon2PasswordHasher } from './infrastructure/security/argon2-password-hasher';
import { RedisAuthStore } from './infrastructure/redis/redis-auth.store';
import { RedisProvider } from './infrastructure/redis/redis.provider';
import { ResendEmailAdapter } from './infrastructure/email/resend-email.adapter';

@Module({
  imports: [
    ConfigModule,
    PassportModule.register({ defaultStrategy: 'jwt-access' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        // strategy directly uses JwtService; secrets are read in strategy
        signOptions: {
          issuer: config.get<string>('JWT_ISSUER', 'nexa-learn'),
        },
      }),
    }),
  ],
  controllers: [AuthController, MeController],
  providers: [
    JwtAccessStrategy,
    JwtAuthGuard,
    OptionalJwtAuthGuard,
    SignupUseCase,
    LoginUseCase,
    RefreshUseCase,
    LogoutUseCase,
    SendEmailVerificationUseCase,
    VerifyEmailUseCase,
    RequestPasswordResetUseCase,
    ResetPasswordUseCase,
    RedisProvider,
    { provide: USER_REPOSITORY, useClass: PrismaUserRepository },
    { provide: SESSION_REPOSITORY, useClass: PrismaSessionRepository },
    {
      provide: EMAIL_VERIFICATION_TOKEN_REPOSITORY,
      useClass: PrismaEmailVerificationTokenRepository,
    },
    {
      provide: PASSWORD_RESET_TOKEN_REPOSITORY,
      useClass: PrismaPasswordResetTokenRepository,
    },
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    { provide: REDIS_AUTH_STORE, useClass: RedisAuthStore },
    { provide: EMAIL_ADAPTER, useClass: ResendEmailAdapter },
  ],
  exports: [JwtAuthGuard, OptionalJwtAuthGuard, PassportModule, RedisProvider, USER_REPOSITORY],
})
export class AuthModule {}
