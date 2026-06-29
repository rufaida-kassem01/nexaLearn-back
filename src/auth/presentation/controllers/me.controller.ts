import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ApiBaseErrorDto } from '../../../common/http/dto/api-envelope.dto';
import { MeResponseDto } from '../dtos/auth-response.dto';

@ApiTags('Auth')
@Controller('auth')
export class MeController {
  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get current user profile',
    description: 'Returns authenticated user data extracted from JWT payload.',
  })
  @ApiOkResponse({
    type: MeResponseDto,
    description: 'Current user profile returned.',
  })
  @ApiBadRequestResponse({ description: 'Bad request.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid JWT.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Resource not found.',
    type: ApiBaseErrorDto,
  })
  me(
    @CurrentUser()
    user: { sub: string; email?: string; username?: string; roles?: string[] },
  ) {
    // roles come from the JWT access-token claims (set at login/signup/refresh).
    // They refresh on the next token refresh, so a role change (e.g. becoming an
    // instructor) is reflected after the access token is renewed.
    return {
      id: user.sub,
      email: user.email ?? null,
      username: user.username ?? null,
      roles: user.roles ?? [],
    };
  }
}
