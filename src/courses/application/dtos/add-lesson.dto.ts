import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LessonContentType } from '../../domain/entities/lesson.entity';

export class AddLessonDto {
  @ApiProperty({ example: '220', description: 'Parent module identifier.' })
  moduleId: bigint;
  @ApiProperty({ example: '101', description: 'Parent course identifier.' })
  courseId: bigint;
  @ApiProperty({
    example: 'Project Setup',
    description: 'Lesson title shown in learning path.',
  })
  title: string;
  @ApiPropertyOptional({
    enum: LessonContentType,
    description: 'Optional lesson content type enum.',
  })
  contentType?: LessonContentType;
  @ApiPropertyOptional({
    nullable: true,
    example: 'https://cdn.example.com/lesson-1.mp4',
    description: 'Optional lesson content URL.',
  })
  contentUrl?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    example: 360,
    description: 'Optional lesson duration in seconds.',
  })
  durationSecs?: number | null;
  @ApiProperty({ example: 1, description: 'Lesson order within module.' })
  orderIndex: number;
  @ApiPropertyOptional({
    example: false,
    description: 'Whether lesson is available as preview.',
  })
  isPreview?: boolean;
  @ApiPropertyOptional({
    example: false,
    description: 'Whether lesson is published.',
  })
  isPublished?: boolean;
  @ApiPropertyOptional({
    nullable: true,
    example: 'Welcome to the first lesson transcript.',
    description: 'Optional transcript text.',
  })
  transcript?: string | null;
  @ApiPropertyOptional({
    example: 'reqaddlesson001',
    description: 'Optional idempotency key for deduplicating retries.',
  })
  idempotencyKey?: string;
}
