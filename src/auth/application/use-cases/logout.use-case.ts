import { Inject, Injectable } from '@nestjs/common';

import { SESSION_REPOSITORY } from '../../domain/repositories/tokens';
import type { SessionRepository } from '../../domain/repositories/session.repository';
import { REDIS_AUTH_STORE } from '../../infrastructure/redis/tokens';
import type { AuthStore } from '../../infrastructure/redis/types';

import { LogoutCommand } from '../dtos/commands.dto';
import { AuditService } from '../../../audit/audit.service';
import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';

@Injectable()
export class LogoutUseCase {
  constructor(
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(REDIS_AUTH_STORE) private readonly authStore: AuthStore,
    private readonly audit: AuditService,
  ) {}

  /**
   * Logout behavior:
   * - Revoke all access tokens issued before "now" via Redis `accessInvalidBeforeMs`
   * - If refresh token is provided, revoke that session (best-effort)
   */
  async execute(command: LogoutCommand): Promise<void> {
    const now = Date.now();
    const ctx = {
      ipAddress: command.clientIp ?? null,
      userAgent: command.userAgent ?? null,
    };

    let sessionId: string | null = null;
    if (command.refreshToken) {
      sessionId = this.extractSessionIdUnsafe(command.refreshToken);
    }

    await this.authStore.invalidateAccessForUser(command.userId, now);

    if (command.refreshToken && sessionId) {
      await this.authStore.revokeSession(sessionId, now);
      await this.sessions.revokeSession(sessionId, new Date(now));
    }

    this.audit.record({
      action: AuditAction.AUTH_LOGOUT,
      entityType: AuditEntityType.USER,
      entityId: command.userId,
      actorUserId: command.userId,
      subjectUserId: command.userId,
      metadata: {
        accessTokensInvalidated: true,
        targetedSessionRevoked: Boolean(sessionId),
      },
      ...ctx,
    });

    if (sessionId) {
      this.audit.record({
        action: AuditAction.SESSION_REVOKED,
        entityType: AuditEntityType.SESSION,
        entityId: sessionId,
        actorUserId: command.userId,
        subjectUserId: command.userId,
        metadata: { source: 'logout' },
        ...ctx,
      });
    }
  }

  private extractSessionIdUnsafe(refreshToken: string): string | null {
    // best-effort extraction without verifying signature; used only for logout revocation.
    try {
      const [, payloadB64] = refreshToken.split('.');
      if (!payloadB64) return null;
      const json = Buffer.from(payloadB64, 'base64url').toString('utf8');
      const payload = JSON.parse(json) as { sid?: string };
      return payload.sid ?? null;
    } catch {
      return null;
    }
  }
}
