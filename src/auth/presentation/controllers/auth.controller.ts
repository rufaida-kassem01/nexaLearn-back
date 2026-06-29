import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { LoginUseCase } from '../../application/use-cases/login.use-case';
import { LogoutUseCase } from '../../application/use-cases/logout.use-case';
import { RefreshUseCase } from '../../application/use-cases/refresh.use-case';
import { RequestPasswordResetUseCase } from '../../application/use-cases/request-password-reset.use-case';
import { ResetPasswordUseCase } from '../../application/use-cases/reset-password.use-case';
import { SendEmailVerificationUseCase } from '../../application/use-cases/send-email-verification.use-case';
import { SignupUseCase } from '../../application/use-cases/signup.use-case';
import { VerifyEmailUseCase } from '../../application/use-cases/verify-email.use-case';

import { CurrentUser } from '../decorators/current-user.decorator';
import { LoginRequest } from '../dtos/login.request';
import { LogoutRequest } from '../dtos/logout.request';
import { RefreshRequest } from '../dtos/refresh.request';
import { RequestPasswordResetRequest } from '../dtos/request-password-reset.request';
import { ResetPasswordRequest } from '../dtos/reset-password.request';
import { SignupRequest } from '../dtos/signup.request';
import { VerifyEmailQuery } from '../dtos/verify-email.request';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';

import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  AccountLockedError,
  EmailAlreadyInUseError,
  InvalidCredentialsError,
  TokenReuseDetectedError,
  UnauthorizedError,
  UsernameTakenError,
} from '../../domain/exceptions/auth.exceptions';
import { LoginThrottlerGuard } from '../guards/login-throttler.guard';
import {
  trustedClientIp,
  trustedUserAgent,
} from '../../../common/http/trusted-request';
import { ApiBaseErrorDto } from '../../../common/http/dto/api-envelope.dto';
import {
  AuthTokensResponseDto,
  LogoutResponseDto,
} from '../dtos/auth-response.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly signup: SignupUseCase,
    private readonly login: LoginUseCase,
    private readonly refresh: RefreshUseCase,
    private readonly logout: LogoutUseCase,
    private readonly sendEmailVerification: SendEmailVerificationUseCase,
    private readonly verifyEmail: VerifyEmailUseCase,
    private readonly requestPasswordReset: RequestPasswordResetUseCase,
    private readonly resetPassword: ResetPasswordUseCase,
  ) {}

  // 🔵 Signup: 3 requests per 60 seconds (Tracked by IP only)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 100, ttl: 60000 } })
  @Post('signup')
  @ApiOperation({
    summary: 'Register a new account',
    description: 'Creates a user and returns JWT access/refresh tokens.',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    type: AuthTokensResponseDto,
    description: 'Account created and tokens issued.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid signup payload.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Resource not found.',
    type: ApiBaseErrorDto,
  })
  async signupRoute(@Body() body: SignupRequest, @Req() req: Request) {
    try {
      return await this.signup.execute({
        username: body.username,
        email: body.email,
        password: body.password,
        firstName: body.firstName,
        lastName: body.lastName,
        clientIp: trustedClientIp(req),
        userAgent: trustedUserAgent(req),
      });
    } catch (e) {
      if (e instanceof EmailAlreadyInUseError) {
        throw new HttpException(e.message, HttpStatus.CONFLICT);
      }
      if (e instanceof UsernameTakenError) {
        throw new HttpException(e.message, HttpStatus.CONFLICT);
      }
      throw e;
    }
  }

  // 🔴 Login: 5 requests per 60 seconds (Tracked by IP + Email)
  @UseGuards(LoginThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 600 } })
  @Post('login')
  @ApiOperation({
    summary: 'Authenticate an existing user',
    description: 'Validates credentials and returns JWT access/refresh tokens.',
  })
  @ApiOkResponse({
    type: AuthTokensResponseDto,
    description: 'Credentials accepted and tokens issued.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid login payload.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid credentials.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Resource not found.',
    type: ApiBaseErrorDto,
  })
  async loginRoute(@Body() body: LoginRequest, @Req() req: Request) {
    try {
      return await this.login.execute({
        email: body.email,
        password: body.password,
        clientIp: trustedClientIp(req),
        userAgent: trustedUserAgent(req),
      });
    } catch (e) {
      if (e instanceof InvalidCredentialsError) {
        throw new HttpException(e.message, HttpStatus.UNAUTHORIZED);
      }
      if (e instanceof AccountLockedError) {
        throw new HttpException(e.message, 423);
      }
      throw e;
    }
  }

  // 🟡 Refresh: 10 requests per 60 seconds (Tracked by IP only)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 100, ttl: 60000 } })
  @Post('refresh')
  @ApiOperation({
    summary: 'Refresh access token',
    description: 'Exchanges a valid refresh token for a new token pair.',
  })
  @ApiOkResponse({
    type: AuthTokensResponseDto,
    description: 'Token pair rotated successfully.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid refresh payload.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Refresh token invalid.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Resource not found.',
    type: ApiBaseErrorDto,
  })
  async refreshRoute(@Body() body: RefreshRequest, @Req() req: Request) {
    try {
      return await this.refresh.execute({
        refreshToken: body.refreshToken,
        clientIp: trustedClientIp(req),
        userAgent: trustedUserAgent(req),
      });
    } catch (e) {
      if (e instanceof TokenReuseDetectedError) {
        throw new HttpException(e.message, HttpStatus.UNAUTHORIZED);
      }
      if (e instanceof UnauthorizedError) {
        throw new HttpException(e.message, HttpStatus.UNAUTHORIZED);
      }
      throw e;
    }
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Logout current user',
    description: 'Revokes refresh token/session for the authenticated user.',
  })
  @ApiOkResponse({
    type: LogoutResponseDto,
    description: 'Logout completed successfully.',
  })
  @ApiBadRequestResponse({
    description: 'Invalid logout payload.',
    type: ApiBaseErrorDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid JWT.',
    type: ApiBaseErrorDto,
  })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({
    description: 'Resource not found.',
    type: ApiBaseErrorDto,
  })
  async logoutRoute(
    @CurrentUser() user: { sub: string },
    @Body() body: LogoutRequest,
    @Req() req: Request,
  ) {
    await this.logout.execute({
      userId: user.sub,
      refreshToken: body.refreshToken,
      clientIp: trustedClientIp(req),
      userAgent: trustedUserAgent(req),
    });
    return { ok: true };
  }

  @UseGuards(JwtAuthGuard, ThrottlerGuard)
  @Throttle({ default: { limit: 100, ttl: 60000 } })
  @Post('send-verification')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Send email verification',
    description: 'Sends a verification link to the authenticated user.',
  })
  @ApiOkResponse({ description: 'Verification email sent.' })
  @ApiBadRequestResponse({ description: 'Invalid request.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  async sendVerificationRoute(@CurrentUser() user: { sub: string }) {
    return this.sendEmailVerification.execute({ userId: user.sub });
  }

  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 100, ttl: 60000 } })
  @Get('verify-email')
  @ApiOperation({
    summary: 'Verify email',
    description: 'Consumes an email verification token.',
  })
  @ApiOkResponse({ description: 'Email verified successfully.' })
  @ApiBadRequestResponse({ description: 'Invalid token.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Invalid or expired token.', type: ApiBaseErrorDto })
  async verifyEmailRoute(@Query() query: VerifyEmailQuery) {
    return this.verifyEmail.execute({ token: query.token });
  }

  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 100, ttl: 60000 } })
  @Post('request-password-reset')
  @ApiOperation({
    summary: 'Request password reset',
    description:
      'Accepts a password reset request without revealing whether the email exists.',
  })
  @ApiOkResponse({ description: 'Accepted. If the email exists, instructions will be sent.' })
  @ApiBadRequestResponse({ description: 'Invalid email.', type: ApiBaseErrorDto })
  async requestPasswordResetRoute(
    @Body() body: RequestPasswordResetRequest,
    @Req() req: Request,
  ) {
    return this.requestPasswordReset.execute({
      email: body.email,
      clientIp: trustedClientIp(req),
      userAgent: trustedUserAgent(req),
    });
  }

  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 100, ttl: 60000 } })
  @Post('reset-password')
  @ApiOperation({
    summary: 'Reset password',
    description: 'Consumes a password reset token and updates the password.',
  })
  @ApiOkResponse({ description: 'Password reset successfully.' })
  @ApiBadRequestResponse({ description: 'Invalid token or weak password.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Invalid or expired token.', type: ApiBaseErrorDto })
  async resetPasswordRoute(@Body() body: ResetPasswordRequest, @Req() req: Request) {
    return this.resetPassword.execute({
      token: body.token,
      password: body.password,
      clientIp: trustedClientIp(req),
      userAgent: trustedUserAgent(req),
    });
  }
}
