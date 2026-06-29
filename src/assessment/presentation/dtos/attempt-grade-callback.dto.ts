import {
  IsBoolean,
  IsOptional,
  IsString,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AttemptGradeCallbackDto {
  @ApiProperty({ description: 'The AttemptAnswer id.' })
  @IsString()
  answerId!: string;

  @ApiProperty({ description: 'Whether the answer was correct.' })
  @IsBoolean()
  isCorrect!: boolean;

  @ApiPropertyOptional({ description: 'Optional grading feedback from the pipeline.' })
  @IsOptional()
  @IsString()
  feedback?: string;
}
