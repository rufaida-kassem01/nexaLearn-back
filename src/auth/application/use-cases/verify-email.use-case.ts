import { Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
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
import { hashToken } from '../services/token-generation.service';

@Injectable()
export class VerifyEmailUseCase {
  private readonly logger = new Logger(VerifyEmailUseCase.name);

  constructor(
    @Inject(EMAIL_VERIFICATION_TOKEN_REPOSITORY)
    private readonly tokenRepo: EmailVerificationTokenRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(EMAIL_ADAPTER) private readonly email: EmailAdapter,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly audit: AuditService,
  ) {}

  async execute(command: { token: string }): Promise<{ verified: boolean }> {
    const tokenHash = hashToken(command.token);
    const now = new Date();

    const user = await this.tokenRepo.runInTransaction(async (tx) => {
      const token = await this.tokenRepo.findByHash(tokenHash, tx);
      if (!token || token.consumedAt || token.expiresAt <= now) {
        throw new UnauthorizedException('Invalid or expired verification token');
      }

      const userRecord = await this.users.findById(token.userId);
      if (!userRecord || userRecord.isDeleted) {
        throw new UnauthorizedException('Invalid or expired verification token');
      }

      await this.tokenRepo.markConsumed(token.id, now, tx);
      await this.users.markVerified(token.userId, tx);

      await this.outboxPublisher.publish(tx, {
        id: randomUUID(),
        eventName: 'UserEmailVerified',
        payload: {
          userId: userRecord.id,
          email: userRecord.email,
          verifiedAt: now.toISOString(),
        },
      });

      return userRecord;
    });

    this.email
      .sendWelcomeEmail(user.email, user.username)
      .catch((e) => this.logger.error(e));

    this.audit.record({
      action: AuditAction.USER_EMAIL_VERIFIED,
      entityType: AuditEntityType.EMAIL_VERIFICATION,
      actorUserId: user.id,
      subjectUserId: user.id,
      metadata: { email: user.email },
    });

    return { verified: true };
  }
}
