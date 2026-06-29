import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';

import type { UserRepository } from '../../domain/repositories/user.repository';
import type { SessionRepository } from '../../domain/repositories/session.repository';
import {
  USER_REPOSITORY,
  SESSION_REPOSITORY,
} from '../../domain/repositories/tokens';
import { PASSWORD_HASHER } from '../../domain/security/tokens';
import type { PasswordHasher } from '../../domain/security/password-hasher';
import {
  AccountLockedError,
  InvalidCredentialsError,
} from '../../domain/exceptions/auth.exceptions';
import { REDIS_AUTH_STORE } from '../../infrastructure/redis/tokens';
import type { AuthStore } from '../../infrastructure/redis/types';

import { LoginCommand } from '../dtos/commands.dto';
import { AuthResultDto } from '../dtos/auth.dto';
import { sessionExpiryFromRefreshTtl } from '../utils/session-expiry';
import { AuditService } from '../../../audit/audit.service';
import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';

function sha256(input: string) {
  return createHash('sha256').update(input).digest('hex');
}

@Injectable()
export class LoginUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(REDIS_AUTH_STORE) private readonly authStore: AuthStore,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async execute(command: LoginCommand): Promise<AuthResultDto> {
    const email = command.email.toLowerCase();
    const user = await this.users.findByEmail(email);
    if (!user) {
      this.audit.record({
        action: AuditAction.AUTH_LOGIN_FAILED,
        entityType: AuditEntityType.AUTH,
        metadata: { reason: 'invalid_credentials' },
        ipAddress: command.clientIp ?? null,
        userAgent: command.userAgent ?? null,
      });
      throw new InvalidCredentialsError('Invalid credentials');
    }

    if (!user.isActive || user.isDeleted) {
      this.audit.record({
        action: AuditAction.AUTH_LOGIN_FAILED,
        entityType: AuditEntityType.USER,
        entityId: user.id,
        subjectUserId: user.id,
        metadata: { reason: 'account_inactive_or_deleted' },
        ipAddress: command.clientIp ?? null,
        userAgent: command.userAgent ?? null,
      });
      throw new InvalidCredentialsError('Invalid credentials');
    }

    if (user.isLocked()) {
      this.audit.record({
        action: AuditAction.AUTH_LOGIN_FAILED,
        entityType: AuditEntityType.USER,
        entityId: user.id,
        subjectUserId: user.id,
        metadata: { reason: 'account_locked' },
        ipAddress: command.clientIp ?? null,
        userAgent: command.userAgent ?? null,
      });
      throw new AccountLockedError('Account temporarily locked');
    }

    const ok = await this.hasher.verify(user.passwordHash, command.password);
    if (!ok) {
      const maxAttempts = Number(
        this.config.get<string>('AUTH_MAX_FAILED_LOGIN_ATTEMPTS') ?? '5',
      );
      const lockoutMinutes = Number(
        this.config.get<string>('AUTH_LOCKOUT_MINUTES') ?? '15',
      );
      await this.users.registerFailedPasswordAttempt(user.id, {
        maxAttempts: Number.isFinite(maxAttempts) ? maxAttempts : 5,
        lockoutMinutes: Number.isFinite(lockoutMinutes) ? lockoutMinutes : 15,
      });
      await this.users.appendLoginHistory({
        userId: user.id,
        ipAddress: command.clientIp ?? null,
        userAgent: command.userAgent ?? null,
        succeeded: false,
        failureReason: 'invalid_password',
      });
      this.audit.record({
        action: AuditAction.AUTH_LOGIN_FAILED,
        entityType: AuditEntityType.USER,
        entityId: user.id,
        subjectUserId: user.id,
        metadata: { reason: 'invalid_password' },
        ipAddress: command.clientIp ?? null,
        userAgent: command.userAgent ?? null,
      });
      throw new InvalidCredentialsError('Invalid credentials');
    }

    const now = new Date();
    await this.users.touchSuccessfulLogin(user.id, now);
    await this.users.appendLoginHistory({
      userId: user.id,
      ipAddress: command.clientIp ?? null,
      userAgent: command.userAgent ?? null,
      succeeded: true,
    });

    const session = await this.sessions.create({
      userId: user.id,
      refreshTokenHash: 'PENDING',
      userAgent: command.userAgent ?? null,
      ipAddress: command.clientIp ?? null,
      expiresAt: sessionExpiryFromRefreshTtl(this.config),
    });

    const roles = await this.users.getRoleNames(user.id);

    const accessToken = await this.signAccessToken({
      sub: user.id,
      email: user.email,
      username: user.username,
      roles,
    });

    const { refreshToken, refreshJti } = await this.signRefreshToken({
      sub: user.id,
      sid: session.id,
    });

    await this.sessions.updateRefreshTokenHash({
      sessionId: session.id,
      refreshTokenHash: sha256(refreshToken),
    });

    await this.authStore.registerSession({
      userId: user.id,
      sessionId: session.id,
      currentRefreshJti: refreshJti,
      accessInvalidBeforeMs: null,
      email: user.email,
      username: user.username,
    });

    const ctx = {
      ipAddress: command.clientIp ?? null,
      userAgent: command.userAgent ?? null,
    };
    this.audit.record({
      action: AuditAction.AUTH_LOGIN_SUCCESS,
      entityType: AuditEntityType.USER,
      entityId: user.id,
      actorUserId: user.id,
      subjectUserId: user.id,
      ...ctx,
    });
    this.audit.record({
      action: AuditAction.SESSION_CREATED,
      entityType: AuditEntityType.SESSION,
      entityId: session.id,
      actorUserId: user.id,
      subjectUserId: user.id,
      metadata: { source: 'login' },
      ...ctx,
    });

    return {
      user: { id: user.id, email: user.email, username: user.username, roles },
      accessToken,
      refreshToken,
    };
  }

  private async signAccessToken(payload: {
    sub: string;
    email: string;
    username: string;
    roles: string[];
  }) {
    const expiresIn =
      this.config.get<string>('JWT_ACCESS_TTL') ?? ('15m' as any);
    return this.jwt.signAsync(payload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET')!,
      expiresIn,
    } as any);
  }

  private async signRefreshToken(payload: { sub: string; sid: string }) {
    const jti = randomUUID();
    const token = await this.jwt.signAsync(
      { ...payload, jti, typ: 'refresh' },
      {
        secret: this.config.get<string>('JWT_REFRESH_SECRET')!,
        expiresIn: this.config.get<string>('JWT_REFRESH_TTL') ?? ('30d' as any),
      } as any,
    );
    return { refreshToken: token, refreshJti: jti };
  }
}
