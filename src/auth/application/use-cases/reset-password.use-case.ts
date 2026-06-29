import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'crypto';

import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';
import { AuditService } from '../../../audit/audit.service';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { USER_REPOSITORY } from '../../domain/repositories/tokens';
import type { UserRepository } from '../../domain/repositories/user.repository';
import { PASSWORD_RESET_TOKEN_REPOSITORY } from '../../domain/repositories/password-reset-token.repository';
import type { PasswordResetTokenRepository } from '../../domain/repositories/password-reset-token.repository';
import { SESSION_REPOSITORY } from '../../domain/repositories/tokens';
import type { SessionRepository } from '../../domain/repositories/session.repository';
import { PASSWORD_HASHER } from '../../domain/security/tokens';
import type { PasswordHasher } from '../../domain/security/password-hasher';
import { REDIS_AUTH_STORE } from '../../infrastructure/redis/tokens';
import type { AuthStore } from '../../infrastructure/redis/types';
import { hashToken } from '../services/token-generation.service';

@Injectable()
export class ResetPasswordUseCase {
  constructor(
    @Inject(PASSWORD_RESET_TOKEN_REPOSITORY)
    private readonly tokenRepo: PasswordResetTokenRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(REDIS_AUTH_STORE) private readonly authStore: AuthStore,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly audit: AuditService,
  ) {}

  async execute(command: {
    token: string;
    password: string;
    clientIp?: string | null;
    userAgent?: string | null;
  }): Promise<{ reset: boolean }> {
    const tokenHash = hashToken(command.token);
    const passwordHash = await this.hasher.hash(command.password);
    const now = new Date();

    const userId = await this.tokenRepo.runInTransaction(async (tx) => {
      const token = await this.tokenRepo.findByHash(tokenHash, tx);
      if (!token || token.consumedAt || token.expiresAt <= now) {
        throw new UnauthorizedException('Invalid or expired password reset token');
      }

      const userRecord = await this.users.findById(token.userId);
      if (!userRecord || userRecord.isDeleted) {
        throw new UnauthorizedException('Invalid or expired password reset token');
      }

      await this.tokenRepo.markConsumed(token.id, now, tx);
      await this.users.updatePassword(token.userId, passwordHash, tx);

      await this.outboxPublisher.publish(tx, {
        id: randomUUID(),
        eventName: 'UserPasswordReset',
        payload: {
          userId: token.userId,
          resetAt: now.toISOString(),
        },
      });

      return token.userId;
    });

    await this.sessions.revokeAllForUser(userId, now);
    await this.authStore.revokeAllSessionsForUser(userId, now.getTime());

    this.audit.record({
      action: AuditAction.USER_PASSWORD_RESET_COMPLETED,
      entityType: AuditEntityType.PASSWORD_RESET,
      actorUserId: userId,
      subjectUserId: userId,
      metadata: { sessionsRevoked: true },
      ipAddress: command.clientIp ?? null,
      userAgent: command.userAgent ?? null,
    });
    this.audit.record({
      action: AuditAction.SESSION_REVOKED_ALL_FOR_USER,
      entityType: AuditEntityType.USER,
      entityId: userId,
      actorUserId: userId,
      subjectUserId: userId,
      metadata: { trigger: 'password_reset' },
      ipAddress: command.clientIp ?? null,
      userAgent: command.userAgent ?? null,
    });

    return { reset: true };
  }
}
