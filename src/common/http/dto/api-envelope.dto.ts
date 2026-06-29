import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApiErrorDto {
  @ApiProperty({
    example: 'VALIDATION_ERROR',
    description: 'Machine-readable application error code.',
  })
  code!: string;

  @ApiProperty({
    example: 'Validation failed for one or more fields.',
    description: 'Human-readable error message.',
  })
  message!: string;

  @ApiPropertyOptional({
    example: [{ field: 'email', message: 'email must be an email' }],
    description: 'Optional structured details for debugging/validation.',
  })
  details?: unknown;
}

export class ApiBaseSuccessDto {
  @ApiProperty({
    example: true,
    description: 'Indicates whether the request completed successfully.',
  })
  success!: boolean;

  @ApiPropertyOptional({
    type: 'object',
    nullable: true,
    additionalProperties: false,
    example: null,
    description: 'Error payload. Always null for successful responses.',
  })
  error!: null;
}

export class ApiBaseErrorDto {
  @ApiProperty({
    example: false,
    description: 'Indicates whether the request completed successfully.',
  })
  success!: boolean;

  @ApiPropertyOptional({
    type: 'object',
    nullable: true,
    additionalProperties: false,
    example: null,
    description: 'Data payload. Always null for failed responses.',
  })
  data!: null;

  @ApiProperty({
    type: () => ApiErrorDto,
    description: 'Error object with code and message.',
  })
  error!: ApiErrorDto;
}
