import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsAlphanumeric,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';
import { LessonContentType } from '../../domain/entities/lesson.entity';

export class AddLessonRequestDto {
  @ApiProperty({
    example: 'Setting Up the Project',
    maxLength: 200,
    description: 'Lesson title displayed in the module outline.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    enum: LessonContentType,
    description: 'Optional lesson content type enum.',
  })
  @IsOptional()
  @IsEnum(LessonContentType)
  contentType?: LessonContentType;

  @ApiPropertyOptional({
    example: 'https://cdn.example.com/lesson-1.mp4',
    description: 'Optional content URL for video/document resources.',
  })
  @IsOptional()
  @IsUrl()
  contentUrl?: string;

  @ApiPropertyOptional({
    example: 420,
    minimum: 0,
    description: 'Optional lesson duration in seconds.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  durationSecs?: number;

  @ApiProperty({
    example: 1,
    minimum: 1,
    description: 'Lesson order index within the module.',
  })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  orderIndex: number;

  @ApiPropertyOptional({
    default: false,
    description: 'Whether this lesson is available as preview.',
  })
  @IsOptional()
  @IsBoolean()
  isPreview?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Whether this lesson is published.',
  })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({
    example: 'Lesson transcript text...',
    description: 'Optional transcript for accessibility/search.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  transcript?: string;

  @ApiPropertyOptional({
    example: 'req_add_lesson_001',
    description: 'Optional idempotency key to safely retry the same command.',
  })
  @IsOptional()
  @IsAlphanumeric()
  idempotencyKey?: string;
}
