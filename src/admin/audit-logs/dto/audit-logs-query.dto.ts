import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  MaxLength,
} from 'class-validator';

export class AuditLogsQueryDto {
  @ApiPropertyOptional({
    example: 1,
    description: 'Page number for pagination (1-indexed).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    example: 20,
    description: 'Page size for pagination (max 100).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({
    example: 'AUTH_LOGIN_FAILED',
    description: 'Filter by audit action type.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  action?: string;

  @ApiPropertyOptional({
    example: 'user_123',
    description: 'Filter by actor user identifier.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  actorUserId?: string;

  @ApiPropertyOptional({
    example: 'SESSION',
    description: 'Filter by entity type.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  entityType?: string;

  @ApiPropertyOptional({
    example: '192.168.1.10',
    description: 'Filter by source IP address.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  ipAddress?: string;

  @ApiPropertyOptional({
    example: 'desc',
    description: 'Sort direction by timestamp: asc or desc.',
  })
  @IsOptional()
  @IsString()
  sortDir?: string = 'desc';

  @ApiPropertyOptional({
    example: '2026-04-18T00:00:00.000Z',
    description: 'ISO 8601 start date-time filter.',
  })
  /** ISO 8601 date-time */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  from?: string;

  @ApiPropertyOptional({
    example: '2026-04-18T23:59:59.999Z',
    description: 'ISO 8601 end date-time filter.',
  })
  /** ISO 8601 date-time */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  to?: string;
}
