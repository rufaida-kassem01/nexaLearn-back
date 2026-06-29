import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditAction } from '../../audit/application/audit-action';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuditLogsQueryDto } from './dto/audit-logs-query.dto';

const CRITICAL_ACTIONS: string[] = [
  AuditAction.AUTH_REFRESH_REUSE_DETECTED,
  AuditAction.SESSION_REVOKED_ALL_FOR_USER,
];

const WARNING_ACTIONS: string[] = [
  AuditAction.AUTH_LOGIN_FAILED,
  AuditAction.AUTH_REFRESH_FAILED,
  AuditAction.AUTH_SIGNUP_FAILED,
];

const SUCCESS_ACTIONS: string[] = [
  AuditAction.AUTH_LOGIN_SUCCESS,
  AuditAction.AUTH_REFRESH_SUCCESS,
  AuditAction.AUTH_LOGOUT,
  AuditAction.SESSION_CREATED,
  AuditAction.SESSION_REVOKED,
  AuditAction.USER_EMAIL_VERIFIED,
  AuditAction.USER_CREATED,
];

function startOfUtcDay(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0),
  );
}

function parseDate(s: string | undefined): Date | undefined {
  if (!s?.trim()) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t) : undefined;
}

@Injectable()
export class AdminAuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async findPage(query: AuditLogsQueryDto) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const where = this.buildWhere(query);

    const orderDir = query.sortDir === 'asc' ? 'asc' : 'desc';
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: orderDir },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));

    return {
      data: rows.map((r) => ({
        id: r.id,
        actorUserId: r.actorUserId,
        subjectUserId: r.subjectUserId,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        metadata: r.metadata,
        ipAddress: r.ipAddress,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      limit,
      totalPages,
    };
  }

  private buildWhere(query: AuditLogsQueryDto): Prisma.AuditLogWhereInput {
    const where: Prisma.AuditLogWhereInput = {};
    if (query.action?.trim()) where.action = query.action.trim();
    if (query.actorUserId?.trim()) {
      where.actorUserId = { contains: query.actorUserId.trim() };
    }
    if (query.entityType?.trim()) {
      where.entityType = { contains: query.entityType.trim() };
    }
    if (query.ipAddress?.trim()) {
      where.ipAddress = { contains: query.ipAddress.trim() };
    }
    const from = parseDate(query.from);
    const to = parseDate(query.to);
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = from;
      if (to) where.createdAt.lte = to;
    }
    return where;
  }

  async getInsights() {
    const now = new Date();
    const dayStart = startOfUtcDay(now);
    const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const [
      totalToday,
      failedLoginsToday,
      successfulLoginsToday,
      tokenReuseToday,
      uniqueActorsToday,
      failedByIpToday,
      failedByUser24h,
      recentForSeverity,
      criticalTimelineRows,
    ] = await Promise.all([
      this.prisma.auditLog.count({
        where: { createdAt: { gte: dayStart } },
      }),
      this.prisma.auditLog.count({
        where: {
          createdAt: { gte: dayStart },
          action: AuditAction.AUTH_LOGIN_FAILED,
        },
      }),
      this.prisma.auditLog.count({
        where: {
          createdAt: { gte: dayStart },
          action: AuditAction.AUTH_LOGIN_SUCCESS,
        },
      }),
      this.prisma.auditLog.count({
        where: {
          createdAt: { gte: dayStart },
          action: AuditAction.AUTH_REFRESH_REUSE_DETECTED,
        },
      }),
      this.prisma.auditLog.groupBy({
        by: ['actorUserId'],
        where: {
          createdAt: { gte: dayStart },
          actorUserId: { not: null },
        },
        _count: { _all: true },
      }),
      this.prisma.auditLog.groupBy({
        by: ['ipAddress'],
        where: {
          createdAt: { gte: dayStart },
          action: AuditAction.AUTH_LOGIN_FAILED,
          ipAddress: { not: null },
        },
        _count: { _all: true },
        orderBy: { _count: { id: 'desc' } },
        take: 20,
      }),
      this.prisma.auditLog.groupBy({
        by: ['subjectUserId'],
        where: {
          createdAt: { gte: since24h },
          action: AuditAction.AUTH_LOGIN_FAILED,
          subjectUserId: { not: null },
        },
        _count: { _all: true },
        orderBy: { _count: { id: 'desc' } },
        take: 20,
      }),
      this.prisma.auditLog.findMany({
        where: { createdAt: { gte: since24h } },
        select: { action: true },
      }),
      this.prisma.auditLog.findMany({
        where: {
          createdAt: { gte: since24h },
          action: { in: CRITICAL_ACTIONS },
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          action: true,
          createdAt: true,
          ipAddress: true,
        },
      }),
    ]);

    const suspiciousIpCount = failedByIpToday.filter(
      (r) => (r._count?._all ?? 0) >= 2,
    ).length;

    const activitySummary = {
      critical: 0,
      warning: 0,
      success: 0,
      neutral: 0,
    };
    for (const row of recentForSeverity) {
      const a = row.action;
      if (CRITICAL_ACTIONS.includes(a)) activitySummary.critical++;
      else if (WARNING_ACTIONS.includes(a)) activitySummary.warning++;
      else if (SUCCESS_ACTIONS.includes(a)) activitySummary.success++;
      else activitySummary.neutral++;
    }

    return {
      kpis: {
        totalToday,
        failedLoginsToday,
        successfulLoginsToday,
        tokenReuseToday,
        uniqueActiveUsersToday: uniqueActorsToday.length,
        suspiciousIpCount,
      },
      topAttackedIPs: failedByIpToday
        .filter((r) => r.ipAddress)
        .slice(0, 5)
        .map((r) => ({
          ip: r.ipAddress as string,
          count: r._count._all,
        })),
      topFailedUsers: failedByUser24h
        .filter((r) => r.subjectUserId)
        .slice(0, 5)
        .map((r) => ({
          userId: r.subjectUserId as string,
          count: r._count._all,
        })),
      criticalTimeline: criticalTimelineRows.map((r) => ({
        id: r.id,
        action: r.action,
        createdAt: r.createdAt.toISOString(),
        ipAddress: r.ipAddress ?? '',
      })),
      activitySummary,
    };
  }
}
