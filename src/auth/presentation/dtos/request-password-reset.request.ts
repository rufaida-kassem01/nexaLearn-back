import { ApiProperty } from '@nestjs/swagger';
import { IsEmail } from 'class-validator';

export class RequestPasswordResetRequest {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Email address to receive password reset instructions.',
  })
  @IsEmail()
  email!: string;
}
