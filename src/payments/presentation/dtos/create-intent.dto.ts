import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class CreatePaymentIntentRequestDto {
  @ApiProperty({ example: '101' })
  @IsString()
  courseId!: string;
}

export class CreatePaymentIntentResponseDto {
  @ApiProperty({ example: 'pi_local_123', nullable: true })
  paymentIntentId!: string | null;

  @ApiProperty({ nullable: true })
  clientSecret!: string | null;

  @ApiProperty()
  isFree!: boolean;
}

