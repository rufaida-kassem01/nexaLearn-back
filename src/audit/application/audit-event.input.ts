import type { AuditAction } from './audit-action';
import type { AuditEntityType } from './audit-entity-type';

/**
 * Structured input for audit records. Callers must never place secrets or raw tokens here;
 * `sanitizeAuditMetadata` provides a second line of defense.
 */
export type AuditEventInput = {
  action: AuditAction;
  entityType: AuditEntityType;
  entityId?: string | null;
  actorUserId?: string | null;
  subjectUserId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  /** Stored inside metadata as `userAgent` after truncation. */
  userAgent?: string | null;
};
