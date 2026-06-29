import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';

import type { SessionRepository } from '../../domain/repositories/session.repository';
import type { UserRepository } from '../../domain/repositories/user.repository';
import { SESSION_REPOSITORY, USER_REPOSITORY } from '../../domain/repositories/tokens';
import {
  TokenReuseDetectedError,
  UnauthorizedError,
} from '../../domain/exceptions/auth.exceptions';
import { REDIS_AUTH_STORE } from '../../infrastructure/redis/tokens';
import type { AuthStore } from '../../infrastructure/redis/types';

import { RefreshCommand } from '../dtos/commands.dto';
import { TokenPairDto } from '../dtos/auth.dto';
import { AuditService } from '../../../audit/audit.service';
import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';

function sha256(input: string) {
  return createHash('sha256').update(input).digest('hex');
}

type RefreshPayload = {
  sub: string;
  sid: string;
  jti: string;
  typ?: string;
  iat?: number;
};

/**
 * Refresh token rotation flow (CRITICAL):
 * - Validate old refresh token signature/shape
 * - Check Redis whether this (sessionId, jti) is the current one
 * - If it is current: rotate => mint new access+refresh, store new refresh jti as current, revoke old jti
 * - If an old jti is presented (reused/leaked): detect reuse and revoke ALL sessions for user
 */
@Injectable()
export class RefreshUseCase {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(REDIS_AUTH_STORE) private readonly authStore: AuthStore,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async execute(command: RefreshCommand): Promise<TokenPairDto> {
    const ctx = {
      ipAddress: command.clientIp ?? null,
      userAgent: command.userAgent ?? null,
    };

    let payload: RefreshPayload;
    try {
      payload = await this.verifyRefreshToken(command.refreshToken);
    } catch (e) {
      this.audit.record({
        action: AuditAction.AUTH_REFRESH_FAILED,
        entityType: AuditEntityType.AUTH,
        metadata: { reason: 'invalid_or_expired_refresh' },
        ...ctx,
      });
      throw e;
    }

    const status = await this.authStore.getSessionStatus(payload.sid);
    if (!status || status.revoked) {
      this.audit.record({
        action: AuditAction.AUTH_REFRESH_FAILED,
        entityType: AuditEntityType.SESSION,
        entityId: payload.sid,
        actorUserId: payload.sub,
        subjectUserId: payload.sub,
        metadata: { reason: 'session_revoked_or_missing' },
        ...ctx,
      });
      throw new UnauthorizedError('Session revoked');
    }

    if (status.userId !== payload.sub) {
      this.audit.record({
        action: AuditAction.AUTH_REFRESH_FAILED,
        entityType: AuditEntityType.SESSION,
        entityId: payload.sid,
        metadata: { reason: 'token_session_user_mismatch' },
        ...ctx,
      });
      throw new UnauthorizedError('Invalid token');
    }

    if (status.currentRefreshJti !== payload.jti) {
      // Reuse detected: the presented refresh token is NOT the current token for the session.
      const now = Date.now();
      this.audit.record({
        action: AuditAction.AUTH_REFRESH_REUSE_DETECTED,
        entityType: AuditEntityType.SESSION,
        entityId: payload.sid,
        actorUserId: payload.sub,
        subjectUserId: payload.sub,
        metadata: {
          suspicious: true,
          revokedAllSessionsForUser: true,
        },
        ...ctx,
      });
      await this.authStore.revokeAllSessionsForUser(payload.sub, now);
      await this.sessions.revokeAllForUser(payload.sub, new Date(now));
      this.audit.record({
        action: AuditAction.SESSION_REVOKED_ALL_FOR_USER,
        entityType: AuditEntityType.USER,
        entityId: payload.sub,
        actorUserId: payload.sub,
        subjectUserId: payload.sub,
        metadata: { trigger: 'refresh_token_reuse' },
        ...ctx,
      });
      throw new TokenReuseDetectedError('Refresh token reuse detected');
    }

    // Rotate: mint new pair. Roles are re-read from the DB so a role change
    // (e.g. an approved instructor application) propagates on the next refresh.
    const roles = await this.users.getRoleNames(payload.sub);
    const accessToken = await this.signAccessToken({
      sub: payload.sub,
      email: status.email,
      username: status.username ?? '',
      roles,
    });
    const { refreshToken: newRefreshToken, refreshJti: newJti } =
      await this.signRefreshToken({ sub: payload.sub, sid: payload.sid });

    await this.sessions.updateRefreshTokenHash({
      sessionId: payload.sid,
      refreshTokenHash: sha256(newRefreshToken),
    });

    await this.authStore.rotateRefreshToken({
      sessionId: payload.sid,
      newRefreshJti: newJti,
      oldRefreshJti: payload.jti,
    });

    this.audit.record({
      action: AuditAction.AUTH_REFRESH_SUCCESS,
      entityType: AuditEntityType.SESSION,
      entityId: payload.sid,
      actorUserId: payload.sub,
      subjectUserId: payload.sub,
      metadata: { rotated: true },
      ...ctx,
    });

    return { accessToken, refreshToken: newRefreshToken };
  }

  private async verifyRefreshToken(token: string): Promise<RefreshPayload> {
    try {
      const payload = await this.jwt.verifyAsync<RefreshPayload>(token, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
      if (!payload?.sub || !payload.sid || !payload.jti)
        throw new UnauthorizedError('Invalid refresh token');
      if (payload.typ && payload.typ !== 'refresh')
        throw new UnauthorizedError('Invalid refresh token');
      return payload;
    } catch {
      throw new UnauthorizedError('Invalid refresh token');
    }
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
