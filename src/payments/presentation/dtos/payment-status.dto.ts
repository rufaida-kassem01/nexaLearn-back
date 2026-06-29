import { ApiProperty } from '@nestjs/swagger';

export class PaymentStatusResponseDto {
  @ApiProperty({ example: 'pi_local_123' })
  id!: string;

  @ApiProperty({ example: 'SUCCEEDED' })
  status!: string;

  @ApiProperty({ example: 1000 })
  amount!: number;

  @ApiProperty({ example: 'usd' })
  currency!: string;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ nullable: true })
  paidAt!: Date | null;

  @ApiProperty({ nullable: true })
  refundedAt!: Date | null;
}
