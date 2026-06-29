import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { CourseLevel } from '../../domain/entities/course.entity';

export class CreateCourseRequestDto {
  @ApiProperty({
    example: '1',
    description: 'Instructor user identifier as stringified bigint.',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d+$/, {
    message: 'instructorId must be a numeric string',
  })
  instructorId: string;

  @ApiPropertyOptional({
    example: '3',
    description: 'Optional category identifier as stringified bigint.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, {
    message: 'categoryId must be a numeric string',
  })
  categoryId?: string;

  @ApiProperty({
    example: 'Mastering NestJS',
    maxLength: 200,
    description: 'Course title shown in catalog and details.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    example: 'A complete guide',
    maxLength: 300,
    description: 'Optional short subtitle for the course.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  subtitle?: string;

  @ApiPropertyOptional({
    example: 'Comprehensive NestJS architecture and APIs.',
    description: 'Optional full course description.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    example: 'en',
    default: 'en',
    description: 'Optional language code.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;

  @ApiPropertyOptional({
    enum: CourseLevel,
    description: 'Optional course level enum.',
  })
  @IsOptional()
  @IsEnum(CourseLevel)
  level?: CourseLevel;

  @ApiPropertyOptional({
    example: 'https://cdn.example.com/thumb.jpg',
    description: 'Optional thumbnail URL.',
  })
  @IsOptional()
  @IsUrl()
  thumbnailUrl?: string;

  @ApiPropertyOptional({
    example: 'https://cdn.example.com/preview.mp4',
    description: 'Optional preview video URL.',
  })
  @IsOptional()
  @IsUrl()
  previewVideoUrl?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Whether this course is free for learners.',
  })
  @IsOptional()
  @IsBoolean()
  isFree?: boolean;

  @ApiPropertyOptional({
    example: 49.99,
    minimum: 0,
    description: 'Base price for paid courses.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  basePrice?: number;
}
