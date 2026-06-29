import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SignupRequest {
  @ApiProperty({
    example: 'john_doe',
    description: 'Unique username (letters, numbers, underscores).',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(32)
  @Matches(/^[a-zA-Z0-9_]+$/, {
    message: 'username may contain letters, digits, and underscores only',
  })
  username!: string;

  @ApiProperty({
    example: 'john@example.com',
    description: 'Unique email for account registration.',
  })
  @IsEmail()
  email!: string;

  @ApiProperty({
    example: 'StrongPass123!',
    description: 'Password with minimum length of 8 characters.',
  })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiPropertyOptional({
    example: 'John',
    description: 'Optional first name shown in profile views.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  firstName?: string;

  @ApiPropertyOptional({
    example: 'Doe',
    description: 'Optional last name shown in profile views.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  lastName?: string;
}
