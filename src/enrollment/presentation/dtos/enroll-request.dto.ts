import { IsNotEmpty, IsString } from 'class-validator';

export class EnrollRequestDto {
  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;
}
