import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class VerifyEmailQuery {
  @ApiProperty({
    example: 'a'.repeat(64),
    description: 'Raw email verification token from the verification link.',
  })
  @IsString()
  @MinLength(64)
  @MaxLength(64)
  @Matches(/^[0-9a-f]+$/, { message: 'token must be a hex string' })
  token!: string;
}
