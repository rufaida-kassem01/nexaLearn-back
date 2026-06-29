import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// ── Segment ────────────────────────────────────────────────────────────────

export class TranscriptSegmentDto {
  @ApiProperty({ example: 0.0 })
  @IsNumber()
  start!: number;

  @ApiProperty({ example: 6.2 })
  @IsNumber()
  end!: number;

  @ApiProperty({ example: 'Apache Spark is an open-source...' })
  @IsString()
  @IsNotEmpty()
  text!: string;
}

// ── Transcript ─────────────────────────────────────────────────────────────

export class TranscriptDto {
  @ApiProperty({ example: 'en' })
  @IsString()
  @IsNotEmpty()
  language!: string;

  @ApiProperty({ example: 'Full transcript text...' })
  @IsString()
  @IsNotEmpty()
  fullText!: string;

  @ApiProperty({ type: [TranscriptSegmentDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TranscriptSegmentDto)
  segments!: TranscriptSegmentDto[];

  @ApiPropertyOptional({ example: null, nullable: true })
  @IsOptional()
  @IsString()
  vttUrl?: string | null;
}

// ── Option ─────────────────────────────────────────────────────────────────

export class QuestionOptionDto {
  @ApiProperty({ example: 'Slow disk I/O between MapReduce steps' })
  @IsString()
  @IsNotEmpty()
  text!: string;
}

// ── Question ───────────────────────────────────────────────────────────────

export class QuestionDto {
  @ApiProperty({ example: 'What problem does Spark\u2019s in-memory model primarily solve?' })
  @IsString()
  @IsNotEmpty()
  text!: string;

  @ApiProperty({ example: 'MULTIPLE_CHOICE', enum: ['MULTIPLE_CHOICE', 'TRUE_FALSE'] })
  @IsString()
  @IsIn(['MULTIPLE_CHOICE', 'TRUE_FALSE'])
  type!: string;

  @ApiProperty({ type: [QuestionOptionDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => QuestionOptionDto)
  options!: QuestionOptionDto[];

  @ApiProperty({ example: 0 })
  @IsInt()
  @Min(0)
  correctIndex!: number;

  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  points!: number;

  @ApiPropertyOptional({ example: 'Stated at 0:41\u20131:02 of the transcript.' })
  @IsOptional()
  @IsString()
  justification?: string;
}

// ── Pipeline Error ─────────────────────────────────────────────────────────

export class PipelineErrorDto {
  @ApiProperty({ example: 'WHISPER_TIMEOUT' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Whisper transcription timed out' })
  @IsString()
  @IsNotEmpty()
  message!: string;
}

// ── Root payload ───────────────────────────────────────────────────────────

export class CallbackPayloadDto {
  @ApiProperty({ example: 'b1c1f0e2-9a3e-4f7a-8d21-0c9a7d2e4f10' })
  @IsUUID('4')
  jobId!: string;

  @ApiPropertyOptional({ example: 'px_7f3a91' })
  @IsOptional()
  @IsString()
  externalJobId?: string;

  @ApiPropertyOptional({ enum: ['completed', 'failed'] })
  @IsOptional()
  @IsString()
  @IsIn(['completed', 'failed'])
  status?: string;

  @ApiPropertyOptional({ type: PipelineErrorDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PipelineErrorDto)
  error?: PipelineErrorDto;

  @ApiPropertyOptional({ type: TranscriptDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => TranscriptDto)
  transcript?: TranscriptDto;

  @ApiPropertyOptional({ type: [QuestionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuestionDto)
  questions?: QuestionDto[];
}
