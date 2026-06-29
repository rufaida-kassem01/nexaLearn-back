import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';

export class UpdateLessonProgressDto {
  @ApiProperty({ example: 120, description: 'Total watched seconds (monotonic)' })
  @IsInt()
  @Min(0)
  watchedSeconds!: number;

  @ApiProperty({ example: 120, description: 'Last playback position in seconds' })
  @IsInt()
  @Min(0)
  lastPosition!: number;

  @ApiPropertyOptional({ example: 'abc-123', description: 'Optional idempotency key' })
  @IsOptional()
  idempotencyKey?: string;
}

