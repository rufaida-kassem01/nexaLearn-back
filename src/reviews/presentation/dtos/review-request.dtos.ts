import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ReviewFlagReason } from '../../domain/review-status';

export class CreateReviewDto {
  @ApiProperty({ example: 5, minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ example: 'Excellent course' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;

  @ApiPropertyOptional({ example: 'Clear explanations and great pacing.' })
  @IsOptional()
  @IsString()
  body?: string | null;

  @ApiPropertyOptional({ example: 'idem-abc-123', description: 'Optional idempotency key' })
  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}

export class UpdateReviewDto {
  @ApiPropertyOptional({ example: 4, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional({ example: 'Updated title' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string | null;

  @ApiPropertyOptional({ example: 'Updated body text.' })
  @IsOptional()
  @IsString()
  body?: string | null;
}

export class FlagReviewDto {
  @ApiProperty({ enum: ReviewFlagReason, example: ReviewFlagReason.USER_REPORTED })
  @IsEnum(ReviewFlagReason)
  reason!: ReviewFlagReason;
}
