import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class LogoutRequest {
  @ApiPropertyOptional({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    description:
      'Optional refresh token to revoke current session explicitly on logout.',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}
