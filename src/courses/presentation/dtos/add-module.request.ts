import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsAlphanumeric,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class AddModuleRequestDto {
  @ApiProperty({
    example: 'Introduction to NestJS',
    maxLength: 200,
    description: 'Module title shown to learners.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    example: 'Core concepts and project setup.',
    description: 'Optional module description.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    example: 1,
    minimum: 1,
    description: 'Module order index within the course.',
  })
  @IsInt()
  @Min(1)
  @Type(() => Number)
  orderIndex: number;

  @ApiPropertyOptional({
    default: false,
    description: 'Whether module is published immediately.',
  })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({
    example: 'req_add_module_001',
    description: 'Optional idempotency key to safely retry the same command.',
  })
  @IsOptional()
  @IsAlphanumeric()
  idempotencyKey?: string;
}
