import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ResetPasswordRequest {
  @ApiProperty({
    example: 'a'.repeat(64),
    description: 'Raw password reset token from the reset link.',
  })
  @IsString()
  @MinLength(64)
  @MaxLength(64)
  @Matches(/^[0-9a-f]+$/, { message: 'token must be a hex string' })
  token!: string;

  @ApiProperty({
    example: 'NewStrongPass123!',
    description: 'New account password.',
  })
  @IsString()
  @MinLength(8)
  password!: string;
}
