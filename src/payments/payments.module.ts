import { Module } from '@nestjs/common';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaPaymentIntentRepository } from './infrastructure/persistence/prisma-payment-intent.repository';
import { PAYMENT_INTENT_REPOSITORY } from './domain/repositories/tokens';
import { PaymentIntentRepository } from './domain/repositories/payment-intent.repository';
import { PaymentsController } from './presentation/payments.controller';
import { CreatePaymentIntentUseCase } from './application/use-cases/create-payment-intent.use-case';
import { RequestRefundUseCase } from './application/use-cases/request-refund.use-case';
import { HandleStripeWebhookUseCase } from './application/use-cases/handle-stripe-webhook.use-case';
import { STRIPE_CLIENT } from './application/ports/stripe.client';
import { StripeClientAdapter } from './infrastructure/stripe/stripe.client';
import { COURSE_PRICE_READER } from './application/ports/course-price.reader';
import { PrismaCoursePriceReader } from './infrastructure/persistence/prisma-course-price.reader';
import { PaymentsEnrollmentHandler } from './infrastructure/events/payments-enrollment.handler';
import { PaymentReconciliationService } from './application/services/payment-reconciliation.service';
import { PaymentExpirationService } from './application/services/payment-expiration.service';
import { GetPaymentStatusUseCase } from './application/use-cases/get-payment-status.use-case';

@Module({
  imports: [PrismaModule, EnrollmentModule],
  controllers: [PaymentsController],
  providers: [
    PrismaPaymentIntentRepository,
    { provide: PAYMENT_INTENT_REPOSITORY, useExisting: PrismaPaymentIntentRepository },
    { provide: PaymentIntentRepository, useExisting: PrismaPaymentIntentRepository },
    { provide: STRIPE_CLIENT, useClass: StripeClientAdapter },
    { provide: COURSE_PRICE_READER, useClass: PrismaCoursePriceReader },
    CreatePaymentIntentUseCase,
    RequestRefundUseCase,
    GetPaymentStatusUseCase,
    HandleStripeWebhookUseCase,
    PaymentsEnrollmentHandler,
    PaymentReconciliationService,
    PaymentExpirationService,
  ],
})
export class PaymentsModule {}

