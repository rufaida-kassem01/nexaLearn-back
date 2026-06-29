import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, IsString, Max, Min } from 'class-validator';

/** Date window for detailed course analytics. Both bounds required together. */
export class AnalyticsDateRangeQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01', description: 'ISO date — window start (inclusive).' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ example: '2026-06-30', description: 'ISO date — window end (inclusive).' })
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class RevenueQueryDto {
  @ApiPropertyOptional({ example: 2026, description: 'Restrict monthly breakdown to a single calendar year (UTC).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}

export class StudentsQueryDto {
  @ApiPropertyOptional({
    example: '2026-02-11T09:30:00.000Z|a1b2c3d4',
    description: 'Opaque keyset cursor from the previous page (nextCursor).',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ example: 25, default: 25, description: 'Page size (1-100).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
