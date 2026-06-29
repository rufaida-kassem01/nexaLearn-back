import { ApiProperty } from '@nestjs/swagger';
import { ApiBaseSuccessDto } from '../../../common/http/dto/api-envelope.dto';

class AuditLogItemDto {
  @ApiProperty({ example: '501', description: 'Audit log row identifier.' })
  id!: string;

  @ApiProperty({
    nullable: true,
    example: 'user_123',
    description: 'Actor user identifier.',
  })
  actorUserId!: string | null;

  @ApiProperty({
    nullable: true,
    example: 'user_555',
    description: 'Subject user identifier.',
  })
  subjectUserId!: string | null;

  @ApiProperty({ example: 'AUTH_LOGIN_FAILED', description: 'Audit action name.' })
  action!: string;

  @ApiProperty({ example: 'SESSION', description: 'Entity type involved in event.' })
  entityType!: string;

  @ApiProperty({
    nullable: true,
    example: '9001',
    description: 'Entity identifier associated with the event.',
  })
  entityId!: string | null;

  @ApiProperty({
    nullable: true,
    example: { reason: 'invalid_password' },
    description: 'Optional metadata payload.',
  })
  metadata!: unknown;

  @ApiProperty({
    nullable: true,
    example: '192.168.1.10',
    description: 'Source IP address.',
  })
  ipAddress!: string | null;

  @ApiProperty({
    example: '2026-04-18T10:11:12.000Z',
    description: 'Event timestamp in ISO 8601 format.',
  })
  createdAt!: string;
}

class AuditLogsPageDto {
  @ApiProperty({ type: [AuditLogItemDto], description: 'Paginated audit log rows.' })
  data!: AuditLogItemDto[];

  @ApiProperty({ example: 125, description: 'Total matching rows count.' })
  total!: number;

  @ApiProperty({ example: 1, description: 'Current page index.' })
  page!: number;

  @ApiProperty({ example: 20, description: 'Current page size.' })
  limit!: number;

  @ApiProperty({ example: 7, description: 'Total pages available.' })
  totalPages!: number;
}

class InsightsPayloadDto {
  @ApiProperty({
    example: {
      totalToday: 120,
      failedLoginsToday: 14,
      successfulLoginsToday: 80,
      tokenReuseToday: 2,
      uniqueActiveUsersToday: 54,
      suspiciousIpCount: 3,
    },
    description: 'Top-level KPI metrics for security audit dashboard.',
  })
  kpis!: Record<string, number>;

  @ApiProperty({
    example: [{ ip: '192.168.1.10', count: 5 }],
    description: 'Top attacked IP addresses.',
  })
  topAttackedIPs!: Array<{ ip: string; count: number }>;

  @ApiProperty({
    example: [{ userId: 'user_123', count: 4 }],
    description: 'Top users with failed login attempts.',
  })
  topFailedUsers!: Array<{ userId: string; count: number }>;

  @ApiProperty({
    example: [
      {
        id: '501',
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        createdAt: '2026-04-18T10:11:12.000Z',
        ipAddress: '192.168.1.10',
      },
    ],
    description: 'Recent critical security timeline entries.',
  })
  criticalTimeline!: Array<{
    id: string;
    action: string;
    createdAt: string;
    ipAddress: string;
  }>;

  @ApiProperty({
    example: { critical: 2, warning: 10, success: 30, neutral: 8 },
    description: 'Activity distribution by severity level.',
  })
  activitySummary!: Record<string, number>;
}

export class AuditLogsListApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: AuditLogsPageDto,
    description: 'Paginated audit logs payload.',
  })
  data!: AuditLogsPageDto;
}

export class AuditInsightsApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: InsightsPayloadDto,
    description: 'Audit insights dashboard payload.',
  })
  data!: InsightsPayloadDto;
}
