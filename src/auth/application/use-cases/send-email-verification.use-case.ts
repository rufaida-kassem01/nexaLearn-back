import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';

import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';
import { AuditService } from '../../../audit/audit.service';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { USER_REPOSITORY } from '../../domain/repositories/tokens';
import type { UserRepository } from '../../domain/repositories/user.repository';
import { EMAIL_VERIFICATION_TOKEN_REPOSITORY } from '../../domain/repositories/email-verification-token.repository';
import type { EmailVerificationTokenRepository } from '../../domain/repositories/email-verification-token.repository';
import { EMAIL_ADAPTER, EmailAdapter } from '../ports/email.adapter';
import {
  generateSecureToken,
  hashToken,
} from '../services/token-generation.service';
import { parseDurationMs } from '../utils/duration';

@Injectable()
export class SendEmailVerificationUseCase {
  private readonly logger = new Logger(SendEmailVerificationUseCase.name);

  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(EMAIL_VERIFICATION_TOKEN_REPOSITORY)
    private readonly tokenRepo: EmailVerificationTokenRepository,
    @Inject(EMAIL_ADAPTER) private readonly email: EmailAdapter,
    private readonly config: ConfigService,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly audit: AuditService,
  ) {}

  async execute(command: { userId: string }): Promise<{ sent: boolean }> {
    const user = await this.users.findById(command.userId);
    if (!user || user.isVerified) {
      return { sent: false };
    }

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
        eventName: 'EmailVerificationRequested',
        payload: {
          tokenId: token.id,
          userId: user.id,
          email: user.email,
          requestedAt: new Date().toISOString(),
        },
      });
    });

    this.email
      .sendEmailVerification(
        user.email,
        user.username,
        this.buildUrl('/auth/verify-email', rawToken),
      )
      .catch((e) => this.logger.error(e));

    this.audit.record({
      action: AuditAction.USER_EMAIL_VERIFICATION_SENT,
      entityType: AuditEntityType.EMAIL_VERIFICATION,
      actorUserId: user.id,
      subjectUserId: user.id,
      metadata: { email: user.email },
    });

    return { sent: true };
  }

  private ttlMs(): number {
    const raw = this.config.get<string>('EMAIL_VERIFICATION_TOKEN_TTL') ?? '24h';
    return parseDurationMs(raw, 24 * 60 * 60 * 1000);
  }

  private buildUrl(path: string, token: string): string {
    const base = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    const url = new URL(path, base);
    url.searchParams.set('token', token);
    return url.toString();
  }
}
