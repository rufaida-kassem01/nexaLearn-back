import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import type { AuditEventInput } from './application/audit-event.input';
import { sanitizeAuditMetadata } from './application/sanitize-audit-metadata';

const USER_AGENT_META_MAX = 512;

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Schedules an audit row insert. Never throws; does not await DB I/O on the caller's stack.
   */
  record(event: AuditEventInput): void {
    let row: Prisma.AuditLogUncheckedCreateInput;
    try {
      row = this.buildCreateInput(event);
    } catch (e) {
      this.logger.warn(`Audit build failed: ${(e as Error).message}`);
      return;
    }

    setImmediate(() => {
      void this.persist(row).catch((err) => {
        this.logger.error('Audit persistence failed', err as Error);
      });
    });
  }

  private buildCreateInput(
    event: AuditEventInput,
  ): Prisma.AuditLogUncheckedCreateInput {
    const meta: Record<string, unknown> = {
      ...(event.metadata ?? {}),
    };
    if (event.userAgent) {
      const ua = event.userAgent.trim();
      meta.userAgent =
        ua.length > USER_AGENT_META_MAX
          ? ua.slice(0, USER_AGENT_META_MAX)
          : ua;
    }
    const metadata = sanitizeAuditMetadata(meta);

    return {
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId ?? undefined,
      actorUserId: event.actorUserId ?? undefined,
      subjectUserId: event.subjectUserId ?? undefined,
      ipAddress: event.ipAddress ?? undefined,
      metadata:
        metadata === undefined
          ? undefined
          : (metadata as Prisma.InputJsonValue),
    };
  }

  private async persist(
    data: Prisma.AuditLogUncheckedCreateInput,
  ): Promise<void> {
    await this.prisma.auditLog.create({ data });
  }
}
