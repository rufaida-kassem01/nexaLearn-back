import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import { CreatePaymentIntentUseCase } from '../application/use-cases/create-payment-intent.use-case';
import { RequestRefundUseCase } from '../application/use-cases/request-refund.use-case';
import { HandleStripeWebhookUseCase } from '../application/use-cases/handle-stripe-webhook.use-case';
import { GetPaymentStatusUseCase } from '../application/use-cases/get-payment-status.use-case';
import { CreatePaymentIntentRequestDto, CreatePaymentIntentResponseDto } from './dtos/create-intent.dto';
import { PaymentStatusResponseDto } from './dtos/payment-status.dto';
import { RefundRequestDto, RefundResponseDto } from './dtos/refund.dto';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly createIntent: CreatePaymentIntentUseCase,
    private readonly refund: RequestRefundUseCase,
    private readonly webhook: HandleStripeWebhookUseCase,
    private readonly getPaymentStatusUseCase: GetPaymentStatusUseCase,
  ) {}

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Get payment status for polling/debugging' })
  @ApiOkResponse({ type: PaymentStatusResponseDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'PaymentIntent not found.', type: ApiBaseErrorDto })
  async getPaymentStatus(
    @Param('id') id: string,
    @CurrentUser() user: { sub: string },
  ): Promise<PaymentStatusResponseDto> {
    return this.getPaymentStatusUseCase.execute({ paymentIntentId: id, userId: user.sub });
  }

  @Post('intent')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Create Stripe PaymentIntent for a paid course' })
  @ApiBody({ type: CreatePaymentIntentRequestDto })
  @ApiOkResponse({ type: CreatePaymentIntentResponseDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Course/price not found.', type: ApiBaseErrorDto })
  async createPaymentIntent(
    @Body() dto: CreatePaymentIntentRequestDto,
    @CurrentUser() user: { sub: string },
  ): Promise<CreatePaymentIntentResponseDto> {
    if (!/^\d+$/.test(dto.courseId)) throw new BadRequestException('courseId must be numeric string');
    const res = await this.createIntent.execute({ userId: user.sub, courseId: BigInt(dto.courseId) });
    return {
      paymentIntentId: res.paymentIntentId || null,
      clientSecret: res.clientSecret,
      isFree: res.isFree,
    };
  }

  @Post(':id/refund')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Request a refund (webhook confirms final state)' })
  @ApiBody({ type: RefundRequestDto })
  @ApiOkResponse({ type: RefundResponseDto })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'PaymentIntent not found.', type: ApiBaseErrorDto })
  async refundPayment(
    @Param('id') id: string,
    @Body() _dto: RefundRequestDto,
    @CurrentUser() user: { sub: string },
  ): Promise<RefundResponseDto> {
    const res = await this.refund.execute({ userId: user.sub, paymentIntentId: id });
    return res;
  }

  @Post('webhook')
  @ApiOperation({ summary: 'Stripe webhook (source of truth)' })
  @ApiOkResponse({ schema: { example: { received: true } } })
  async stripeWebhook(
    @Req() req: { body: Buffer },
    @Headers('stripe-signature') signature?: string,
  ) {
    // req.body is Buffer due to express.raw middleware in main.ts
    return this.webhook.execute({ rawBody: req.body, signature });
  }
}

