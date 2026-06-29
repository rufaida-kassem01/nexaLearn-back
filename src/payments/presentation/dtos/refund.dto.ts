import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class RefundResponseDto {
  @ApiProperty()
  refundRequested!: boolean;
}

export class RefundRequestDto {
  @ApiProperty({ required: false, description: 'Optional refund reason (future)' })
  @IsOptional()
  @IsString()
  reason?: string;
}

