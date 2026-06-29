import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';
import { AuditService } from '../../../audit/audit.service';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { USER_REPOSITORY } from '../../domain/repositories/tokens';
import type { UserRepository } from '../../domain/repositories/user.repository';
import { PASSWORD_RESET_TOKEN_REPOSITORY } from '../../domain/repositories/password-reset-token.repository';
import type { PasswordResetTokenRepository } from '../../domain/repositories/password-reset-token.repository';
import { EMAIL_ADAPTER, EmailAdapter } from '../ports/email.adapter';
import {
  generateSecureToken,
  hashToken,
} from '../services/token-generation.service';
import { parseDurationMs } from '../utils/duration';

@Injectable()
export class RequestPasswordResetUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(PASSWORD_RESET_TOKEN_REPOSITORY)
    private readonly tokenRepo: PasswordResetTokenRepository,
    @Inject(EMAIL_ADAPTER) private readonly email: EmailAdapter,
    private readonly config: ConfigService,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly audit: AuditService,
  ) {}

  async execute(command: {
    email: string;
    clientIp?: string | null;
    userAgent?: string | null;
  }): Promise<{ accepted: true; message: string }> {
    const email = command.email.toLowerCase();
    const user = await this.users.findByEmail(email);

    if (user) {
      const rawToken = generateSecureToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + this.ttlMs());

      await this.tokenRepo.runInTransaction(async (tx) => {
        await this.tokenRepo.deleteAllNonConsumedForUser(user.id, tx);
        await this.tokenRepo.deleteExpiredForUser(user.id, tx);
        const token = await this.tokenRepo.create(
          { userId: user.id, tokenHash, expiresAt },
          tx,
        );
        await this.outboxPublisher.publish(tx, {
          id: randomUUID(),
          eventName: 'PasswordResetRequested',
          payload: {
            tokenId: token.id,
            userId: user.id,
            email: user.email,
            requestedAt: new Date().toISOString(),
          },
        });
      });

      await this.email.sendPasswordResetEmail(
        user.email,
        user.username,
        this.buildUrl('/auth/reset-password', rawToken),
      );

      this.audit.record({
        action: AuditAction.USER_PASSWORD_RESET_REQUESTED,
        entityType: AuditEntityType.PASSWORD_RESET,
        actorUserId: user.id,
        subjectUserId: user.id,
        metadata: { email: user.email },
        ipAddress: command.clientIp ?? null,
        userAgent: command.userAgent ?? null,
      });
    }

    return {
      accepted: true,
      message:
        'If an account exists for this email, password reset instructions will be sent.',
    };
  }

  private ttlMs(): number {
    const raw = this.config.get<string>('PASSWORD_RESET_TOKEN_TTL') ?? '15m';
    return parseDurationMs(raw, 15 * 60 * 1000);
  }

  private buildUrl(path: string, token: string): string {
    const base = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    const url = new URL(path, base);
    url.searchParams.set('token', token);
    return url.toString();
  }
}
