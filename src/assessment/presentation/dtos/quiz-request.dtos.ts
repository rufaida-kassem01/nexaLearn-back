import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionType } from '../../domain/question-type';

export class CreateQuizDto {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, default: 70 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  passingScore?: number;

  @ApiPropertyOptional({ minimum: 1, description: 'Time limit in minutes; omit for untimed.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  timeLimitMins?: number;

  @ApiPropertyOptional({ minimum: 1, description: 'Max attempts; omit for unlimited.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxAttempts?: number;
}

export class OptionInputDto {
  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  optionText!: string;

  @ApiProperty()
  @IsBoolean()
  isCorrect!: boolean;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  orderIndex?: number;
}

export class AddQuestionDto {
  @ApiProperty()
  @IsString()
  questionText!: string;

  @ApiProperty({ enum: QuestionType })
  @IsEnum(QuestionType)
  type!: QuestionType;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  points?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  orderIndex?: number;

  @ApiProperty({ type: [OptionInputDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => OptionInputDto)
  options!: OptionInputDto[];
}

export class UpdateQuestionDto extends AddQuestionDto {}

export class SubmitAnswerDto {
  @ApiProperty({ description: 'Question id (string-encoded bigint).' })
  @IsString()
  questionId!: string;

  @ApiPropertyOptional({ description: 'Selected option id (string-encoded bigint).' })
  @IsOptional()
  @IsString()
  selectedOptionId?: string;

  @ApiPropertyOptional({ description: 'Free-text answer for SHORT_ANSWER questions.' })
  @IsOptional()
  @IsString()
  textAnswer?: string;
}

export class SubmitQuizAttemptDto {
  @ApiProperty({ type: [SubmitAnswerDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubmitAnswerDto)
  answers!: SubmitAnswerDto[];
}
