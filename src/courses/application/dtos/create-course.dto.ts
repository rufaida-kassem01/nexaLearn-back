import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CourseLevel } from '../../domain/entities/course.entity';

export class CreateCourseDto {
  @ApiProperty({ example: '7', description: 'Instructor user identifier.' })
  instructorId: bigint;
  @ApiPropertyOptional({
    nullable: true,
    example: '12',
    description: 'Optional category identifier.',
  })
  categoryId?: bigint | null;
  @ApiProperty({ example: 'Mastering NestJS', description: 'Course title.' })
  title: string;
  @ApiPropertyOptional({
    nullable: true,
    example: 'Production APIs with clean architecture',
    description: 'Optional subtitle.',
  })
  subtitle?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    example: 'Complete NestJS backend engineering path.',
    description: 'Optional detailed description.',
  })
  description?: string | null;
  @ApiPropertyOptional({
    example: 'en',
    description: 'Optional language code.',
  })
  language?: string;
  @ApiPropertyOptional({
    enum: CourseLevel,
    description: 'Optional course level enum.',
  })
  level?: CourseLevel;
  @ApiPropertyOptional({
    nullable: true,
    example: 'https://cdn.example.com/course-thumb.jpg',
    description: 'Optional thumbnail URL.',
  })
  thumbnailUrl?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    example: 'https://cdn.example.com/preview.mp4',
    description: 'Optional preview video URL.',
  })
  previewVideoUrl?: string | null;
  @ApiPropertyOptional({
    example: false,
    description: 'Whether the course is free to access.',
  })
  isFree?: boolean;
  @ApiPropertyOptional({
    example: 39.99,
    description: 'Optional base price for paid courses.',
  })
  basePrice?: number;
}
