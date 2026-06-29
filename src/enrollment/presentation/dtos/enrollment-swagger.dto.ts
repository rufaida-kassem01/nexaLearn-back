import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ApiBaseSuccessDto } from '../../../common/http/dto/api-envelope.dto';
import { IsOptional, IsString } from 'class-validator';

export class ConfirmPaymentRequestDto {
  @ApiPropertyOptional({
    description: 'Optional ISO timestamp for when payment was captured (simulation only).',
    example: '2026-04-19T12:00:00.000Z',
  })
  @IsOptional()
  @IsString()
  paidAt?: string;
}

export class EnrollmentResponseDataDto {
  @ApiProperty({ description: 'Unique enrollment identifier (string representation of BigInt)' })
  id!: string;

  @ApiProperty({ description: 'User identifier who owns the enrollment' })
  userId!: string;

  @ApiProperty({ description: 'Course identifier (string representation of BigInt)' })
  courseId!: string;

  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'CANCELLED', 'REFUNDED'], description: 'Current enrollment status' })
  status!: string;

  @ApiPropertyOptional({ nullable: true, description: 'Timestamp when enrollment became active (ISO string)' })
  activatedAt!: string | null;

  @ApiProperty({ description: 'Enrollment creation timestamp (ISO string)' })
  createdAt!: string;

  @ApiProperty({ description: 'Last update timestamp (ISO string)' })
  updatedAt!: string;
}

export class EnrollmentApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: EnrollmentResponseDataDto,
    description: 'Enrollment data payload.',
  })
  data!: EnrollmentResponseDataDto;
}

export class EnrollmentListItemDto {
  @ApiProperty({ description: 'Unique enrollment identifier (string representation of BigInt)' })
  id!: string;

  @ApiProperty({ description: 'User identifier who owns the enrollment' })
  userId!: string;

  @ApiProperty({ description: 'Course identifier (string representation of BigInt)' })
  courseId!: string;

  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'CANCELLED', 'REFUNDED'], description: 'Current enrollment status' })
  status!: string;

  @ApiPropertyOptional({ nullable: true, description: 'Timestamp when enrollment became active (ISO string)' })
  activatedAt!: string | null;

  @ApiProperty({ description: 'Enrollment creation timestamp (ISO string)' })
  createdAt!: string;

  @ApiProperty({ description: 'Last update timestamp (ISO string)' })
  updatedAt!: string;
}

export class EnrollmentListApiResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: [EnrollmentListItemDto],
    description: 'List of user enrollments.',
  })
  data!: EnrollmentListItemDto[];
}
