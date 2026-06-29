import { Inject, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomUUID, createHash } from 'crypto';

import type { UserRepository } from '../../domain/repositories/user.repository';
import type { SessionRepository } from '../../domain/repositories/session.repository';
import {
  USER_REPOSITORY,
  SESSION_REPOSITORY,
} from '../../domain/repositories/tokens';
import { PASSWORD_HASHER } from '../../domain/security/tokens';
import type { PasswordHasher } from '../../domain/security/password-hasher';
import {
  EmailAlreadyInUseError,
  UsernameTakenError,
} from '../../domain/exceptions/auth.exceptions';

import { SignupCommand } from '../dtos/commands.dto';
import { AuthResultDto } from '../dtos/auth.dto';
import { REDIS_AUTH_STORE } from '../../infrastructure/redis/tokens';
import type { AuthStore } from '../../infrastructure/redis/types';
import { sessionExpiryFromRefreshTtl } from '../utils/session-expiry';
import { AuditService } from '../../../audit/audit.service';
import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';
import { SendEmailVerificationUseCase } from './send-email-verification.use-case';

function sha256(input: string) {
  return createHash('sha256').update(input).digest('hex');
}

@Injectable()
export class SignupUseCase {
  private readonly logger = new Logger(SignupUseCase.name);

  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(REDIS_AUTH_STORE) private readonly authStore: AuthStore,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly sendEmailVerification: SendEmailVerificationUseCase,
  ) {}

  async execute(command: SignupCommand): Promise<AuthResultDto> {
    const email = command.email.toLowerCase();
    const username = command.username.toLowerCase();

    const existingEmail = await this.users.findByEmail(email);
    if (existingEmail) {
      this.audit.record({
        action: AuditAction.AUTH_SIGNUP_FAILED,
        entityType: AuditEntityType.AUTH,
        metadata: { reason: 'email_already_in_use' },
        ipAddress: command.clientIp ?? null,
        userAgent: command.userAgent ?? null,
      });
      throw new EmailAlreadyInUseError('Email already in use');
    }

    const existingUsername = await this.users.findByUsername(username);
    if (existingUsername) {
      this.audit.record({
        action: AuditAction.AUTH_SIGNUP_FAILED,
        entityType: AuditEntityType.AUTH,
        metadata: { reason: 'username_taken' },
        ipAddress: command.clientIp ?? null,
        userAgent: command.userAgent ?? null,
      });
      throw new UsernameTakenError('Username already taken');
    }

    const passwordHash = await this.hasher.hash(command.password);
    const user = await this.users.create({
      username,
      email,
      passwordHash,
      firstName: command.firstName,
      lastName: command.lastName,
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
      action: AuditAction.USER_CREATED,
      entityType: AuditEntityType.USER,
      entityId: user.id,
      actorUserId: user.id,
      subjectUserId: user.id,
      metadata: { username: user.username },
      ...ctx,
    });
    this.audit.record({
      action: AuditAction.SESSION_CREATED,
      entityType: AuditEntityType.SESSION,
      entityId: session.id,
      actorUserId: user.id,
      subjectUserId: user.id,
      metadata: { source: 'signup' },
      ...ctx,
    });

    setImmediate(() => {
      void this.sendEmailVerification
        .execute({ userId: user.id })
        .catch((e) => this.logger.error(e));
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
