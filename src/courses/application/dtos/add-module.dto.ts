import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AddModuleDto {
  @ApiProperty({ example: '101', description: 'Parent course identifier.' })
  courseId: bigint;
  @ApiProperty({ example: 'Introduction', description: 'Module title.' })
  title: string;
  @ApiPropertyOptional({
    nullable: true,
    example: 'Kickoff section for the course.',
    description: 'Optional module description.',
  })
  description?: string | null;
  @ApiProperty({ example: 1, description: 'Module display order within course.' })
  orderIndex: number;
  @ApiPropertyOptional({
    example: false,
    description: 'Whether module is published immediately.',
  })
  isPublished?: boolean;
  @ApiPropertyOptional({
    example: 'reqaddmodule001',
    description: 'Optional idempotency key for deduplicating retries.',
  })
  idempotencyKey?: string;
}
