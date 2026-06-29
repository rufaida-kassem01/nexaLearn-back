import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from 'class-validator';

export class LoginRequest {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Account email address used for login.',
  })
  @IsEmail()
  email!: string;

  @ApiProperty({
    example: 'StrongPass123!',
    description: 'Account password (minimum 8 characters).',
  })
  @IsString()
  @MinLength(8)
  password!: string;
}
