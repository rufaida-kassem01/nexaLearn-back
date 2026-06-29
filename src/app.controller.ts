import { Controller, Get } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AppService } from './app.service';
import { ApiBaseErrorDto, ApiBaseSuccessDto } from './common/http/dto/api-envelope.dto';

class HealthPayloadDto {
  @ApiProperty({
    example: 'Hello World!',
    description: 'Human-readable service greeting.',
  })
  message!: string;
}

class HealthResponseDto extends ApiBaseSuccessDto {
  @ApiProperty({
    type: HealthPayloadDto,
    description: 'Response payload data.',
  })
  data!: HealthPayloadDto;
}

@ApiTags('System')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({
    summary: 'Service root endpoint',
    description: 'Returns a basic service greeting/health response.',
  })
  @ApiOkResponse({
    type: HealthResponseDto,
    description: 'Service reachable.',
  })
  @ApiBadRequestResponse({ description: 'Bad request.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Resource not found.', type: ApiBaseErrorDto })
  getHello(): string {
    return this.appService.getHello();
  }
}
