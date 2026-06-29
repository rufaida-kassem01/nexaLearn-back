import { ApiProperty } from '@nestjs/swagger';
import { ApiBaseSuccessDto } from '../../../common/http/dto/api-envelope.dto';

export class AuthUserDto {
  @ApiProperty({
    example: 'user_123',
    description: 'Unique user identifier.',
  })
  id!: string;

  @ApiProperty({
    example: 'john@example.com',
    description: 'User email address.',
  })
  email!: string;

  @ApiProperty({
    example: 'john_doe',
    description: 'User public username.',
  })
  username!: string;

  @ApiProperty({
    example: ['STUDENT'],
    isArray: true,
    description: 'Role names granted to the user (STUDENT | INSTRUCTOR | ADMIN).',
  })
  roles!: string[];
}

export class AuthTokensDto {
  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.access...',
    description: 'Short-lived JWT access token.',
  })
  accessToken!: string;

  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.refresh...',
    description: 'Long-lived refresh token.',
  })
  refreshToken!: string;

  @ApiProperty({
    type: AuthUserDto,
    description: 'Authenticated user profile payload.',
  })
  user!: AuthUserDto;
}

export class LogoutPayloadDto {
  @ApiProperty({
    example: true,
    description: 'Indicates refresh token revocation has completed.',
  })
  ok!: boolean;
}

export class MePayloadDto {
  @ApiProperty({
    example: 'user_123',
    description: 'Current user identifier from JWT subject.',
  })
  id!: string;

  @ApiProperty({
    nullable: true,
    example: 'john@example.com',
    description: 'Current user email if available in JWT payload.',
  })
  email!: string | null;

  @ApiProperty({
    nullable: true,
    example: 'john_doe',
    description: 'Current username if available in JWT payload.',
  })
  username!: string | null;

  @ApiProperty({
    example: ['STUDENT'],
    isArray: true,
    description: 'Role names from the JWT claims (STUDENT | INSTRUCTOR | ADMIN).',
  })
  roles!: string[];
}

export class AuthTokensResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: AuthTokensDto,
    description: 'Token and user payload.',
  })
  data!: AuthTokensDto;
}

export class LogoutResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: LogoutPayloadDto,
    description: 'Logout operation result.',
  })
  data!: LogoutPayloadDto;
}

export class MeResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: MePayloadDto,
    description: 'Current authenticated user profile payload.',
  })
  data!: MePayloadDto;
}
