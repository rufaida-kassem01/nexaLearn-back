import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma, ReviewFlagReason as PrismaReviewFlagReason } from '@prisma/client';
import {
  DomainEvent,
  InProcessDomainEventDispatcher,
} from '../../../events/in-process-domain-event-dispatcher';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  validateEventProps,
  warnInvalidEvent,
} from '../../../common/events/event-contract-validator';

/**
 * Persists a ReviewFlag row when a review is reported (reviews.review.flagged).
 *
 * The `@@unique([reviewId, reportedByUserId])` constraint is the guarantee that
 * a given user cannot flag the same review twice: the second report raises a
 * P2002 which we swallow as an idempotent no-op. (NULL reporters — system/auto
 * flags — are treated as distinct by Postgres, which is intended; replays of the
 * same event are already blocked upstream by the outbox processed-event ledger.)
 */
@Injectable()
export class ReviewFlagProjectionHandler implements OnModuleInit {
  private readonly logger = new Logger(ReviewFlagProjectionHandler.name);

  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.dispatcher.register('reviews.review.flagged', (event) =>
      this.onReviewFlagged(event),
    );
  }

  private async onReviewFlagged(event: DomainEvent): Promise<void> {
    const props = (event as unknown as { props?: Record<string, unknown> }).props;
    const validation = validateEventProps(props, {
      reviewId: 'string',
      reason: 'string',
    });
    if (!validation.valid) {
      warnInvalidEvent(event.eventName, validation.reason ?? 'invalid payload');
      return;
    }
    const payload = props as {
      reviewId: string;
      reason: string;
      reportedByUserId?: string | null;
    };

    const reason = this.toPrismaReason(payload.reason);
    if (!reason) {
      warnInvalidEvent(event.eventName, `unknown flag reason "${payload.reason}"`);
      return;
    }

    try {
      await this.prisma.reviewFlag.create({
        data: {
          reviewId: payload.reviewId,
          reason,
          reportedByUserId: payload.reportedByUserId ?? null,
        },
      });
    } catch (err) {
      if (this.isUniqueViolation(err)) {
        // Same reporter already flagged this review (or an event replay) — no-op.
        this.logger.debug({
          reviewId: payload.reviewId,
          reportedByUserId: payload.reportedByUserId ?? null,
          status: 'duplicate_flag_ignored',
        });
        return;
      }
      throw err;
    }
  }

  private toPrismaReason(reason: string): PrismaReviewFlagReason | null {
    return reason in PrismaReviewFlagReason
      ? (reason as PrismaReviewFlagReason)
      : null;
  }

  private isUniqueViolation(err: unknown): boolean {
    return (
      err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
    );
  }
}
