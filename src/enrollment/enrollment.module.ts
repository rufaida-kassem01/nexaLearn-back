import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module';
import { RedisProvider } from '../auth/infrastructure/redis/redis.provider';
import { EventsModule } from '../events/events.module';
import { PrismaModule } from '../prisma/prisma.module';
import { COURSE_EXISTS_READER } from './application/ports/course-exists.port';
import { COURSE_PRICING_READER } from './application/ports/course-pricing.port';
import { COURSE_PROGRESS_READ } from './application/ports/course-progress-read.port';
import { ENROLLMENT_COMMAND_IDEMPOTENCY } from './application/ports/enrollment-command-idempotency.port';
import {
  ENROLLMENT_EVENT_BUS,
  EnrollmentEventBus,
} from './application/ports/enrollment-event-bus.port';
import { EnrollmentPaymentOrchestrator } from './application/services/enrollment-payment-orchestrator.service';
import { PaymentApplicationService } from './application/services/payment.application.service';
import { RefundPolicyService } from './application/services/refund-policy.service';
import { ActivateEnrollmentFromPaymentUseCase } from './application/use-cases/activate-enrollment-from-payment.use-case';
import { ActivateEnrollmentUseCase } from './application/use-cases/activate-enrollment.use-case';
import { CancelEnrollmentUseCase } from './application/use-cases/cancel-enrollment.use-case';
import { CheckEnrollmentAccessUseCase } from './application/use-cases/check-enrollment-access.use-case';
import { ConfirmEnrollmentPaymentUseCase } from './application/use-cases/confirm-enrollment-payment.use-case';
import { CreateAndActivatePaidEnrollmentUseCase } from './application/use-cases/create-and-activate-paid-enrollment.use-case';
import { CreatePendingEnrollmentUseCase } from './application/use-cases/create-pending-enrollment.use-case';
import { EnrollInFreeCourseUseCase } from './application/use-cases/enroll-in-free-course.use-case';
import { EnrollUserInCourseUseCase } from './application/use-cases/enroll-user-in-course.use-case';
import { GetMyEnrollmentUseCase } from './application/use-cases/get-my-enrollment.use-case';
import { ListMyEnrollmentsUseCase } from './application/use-cases/list-my-enrollments.use-case';
import { RefundEnrollmentUseCase } from './application/use-cases/refund-enrollment.use-case';
import {
  ENROLLMENT_ACCESS_PORT,
  ENROLLMENT_REPOSITORY,
} from './domain/repositories/tokens';
import { EnrollmentAccessPortAdapter } from './infrastructure/adapters/enrollment-access-port.adapter';
import { RedisEnrollmentCacheRepository } from './infrastructure/caching/redis-enrollment-cache.repository';
import { enrollmentInfrastructureProviders } from './infrastructure/enrollment-infrastructure.providers';
import { InProcessEnrollmentEventBus } from './infrastructure/events/in-process-enrollment-event-bus';
import { PrismaCourseExistsReader } from './infrastructure/persistence/prisma-course-exists.reader';
import { PrismaCoursePricingReader } from './infrastructure/persistence/prisma-course-pricing.reader';
import { PrismaCourseProgressReadAdapter } from './infrastructure/persistence/prisma-course-progress.read';
import { PrismaEnrollmentCommandIdempotencyStore } from './infrastructure/persistence/prisma-enrollment-command-idempotency.store';
import { PrismaEnrollmentRepository } from './infrastructure/persistence/prisma-enrollment.repository';
import { EnrollmentController } from './presentation/controllers/enrollment.controller';
import { EnrollmentApiController } from './presentation/enrollment-api.controller';
import { EnrollmentGuard } from './presentation/guards/enrollment.guard';
import { EnrollmentIdempotencyInterceptor } from './presentation/interceptors/enrollment-idempotency.interceptor';
import { MeEnrollmentsController } from './presentation/me-enrollments.controller';

@Global()
@Module({
  imports: [PrismaModule, EventsModule, AuthModule, ConfigModule],
  // Route overlap: EnrollmentController and EnrollmentApiController both expose
  // POST courses/:courseId/enroll. The legacy controller handles free-only
  // enrollment with body idempotency; the API controller handles checkout
  // semantics with the Idempotency-Key interceptor.
  controllers: [
    EnrollmentController,
    EnrollmentApiController,
    MeEnrollmentsController,
  ],
  providers: [
    PrismaCourseExistsReader,
    { provide: COURSE_EXISTS_READER, useExisting: PrismaCourseExistsReader },
    PrismaCoursePricingReader,
    { provide: COURSE_PRICING_READER, useExisting: PrismaCoursePricingReader },
    PrismaCourseProgressReadAdapter,
    {
      provide: COURSE_PROGRESS_READ,
      useExisting: PrismaCourseProgressReadAdapter,
    },
    PrismaEnrollmentRepository,
    {
      provide: ENROLLMENT_REPOSITORY,
      useFactory: (
        inner: PrismaEnrollmentRepository,
        redis: RedisProvider,
        config: ConfigService,
      ) => new RedisEnrollmentCacheRepository(inner, redis, config),
      inject: [PrismaEnrollmentRepository, RedisProvider, ConfigService],
    },
    PrismaEnrollmentCommandIdempotencyStore,
    {
      provide: ENROLLMENT_COMMAND_IDEMPOTENCY,
      useExisting: PrismaEnrollmentCommandIdempotencyStore,
    },
    {
      provide: EnrollmentEventBus,
      useClass: InProcessEnrollmentEventBus,
    },
    {
      provide: ENROLLMENT_EVENT_BUS,
      useExisting: EnrollmentEventBus,
    },
    EnrollmentAccessPortAdapter,
    {
      provide: ENROLLMENT_ACCESS_PORT,
      useExisting: EnrollmentAccessPortAdapter,
    },
    RefundPolicyService,
    PaymentApplicationService,
    EnrollmentPaymentOrchestrator,
    EnrollInFreeCourseUseCase,
    CreatePendingEnrollmentUseCase,
    ActivateEnrollmentUseCase,
    CheckEnrollmentAccessUseCase,
    EnrollUserInCourseUseCase,
    CreateAndActivatePaidEnrollmentUseCase,
    ActivateEnrollmentFromPaymentUseCase,
    ConfirmEnrollmentPaymentUseCase,
    CancelEnrollmentUseCase,
    RefundEnrollmentUseCase,
    GetMyEnrollmentUseCase,
    ListMyEnrollmentsUseCase,
    EnrollmentGuard,
    EnrollmentIdempotencyInterceptor,
    ...enrollmentInfrastructureProviders,
  ],
  exports: [
    CheckEnrollmentAccessUseCase,
    EnrollmentGuard,
    EnrollmentEventBus,
    ENROLLMENT_EVENT_BUS,
    ENROLLMENT_ACCESS_PORT,
    EnrollmentPaymentOrchestrator,
    CreateAndActivatePaidEnrollmentUseCase,
  ],
})
export class EnrollmentModule {}
