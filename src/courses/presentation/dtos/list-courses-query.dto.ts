import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min, Matches } from 'class-validator';

export class ListCoursesQueryDto {
  @ApiPropertyOptional({
    example: 20,
    description: 'Maximum number of courses to return (max 100).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({
    example: '100',
    description: 'Cursor for cursor-based pagination (BigInt as string).',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'cursor must be a numeric string' })
  cursor?: string;
}
