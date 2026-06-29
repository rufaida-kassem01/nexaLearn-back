import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PaymentProvider, PaymentStatus } from "@prisma/client";
import { EnrollmentAccessPort } from "../../../enrollment/domain/ports/enrollment-access.port";
import { EnrollmentStatus } from "../../../enrollment/domain/enrollment-status";
import { ENROLLMENT_ACCESS_PORT } from "../../../enrollment/domain/repositories/tokens";
import { PrismaService } from "../../../prisma/prisma.service";
import { PaymentIntentRepository } from "../../domain/repositories/payment-intent.repository";
import { PAYMENT_INTENT_REPOSITORY } from "../../domain/repositories/tokens";
import {
  COURSE_PRICE_READER,
  CoursePriceReader,
} from "../ports/course-price.reader";
import { STRIPE_CLIENT, StripeClientPort } from "../ports/stripe.client";

@Injectable()
export class CreatePaymentIntentUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(COURSE_PRICE_READER) private readonly prices: CoursePriceReader,
    @Inject(STRIPE_CLIENT) private readonly stripe: StripeClientPort,
    @Inject(PAYMENT_INTENT_REPOSITORY)
    private readonly intents: PaymentIntentRepository,
    @Inject(ENROLLMENT_ACCESS_PORT)
    private readonly enrollmentAccess: EnrollmentAccessPort,
  ) {}

  async execute(input: { userId: string; courseId: bigint }): Promise<{
    paymentIntentId: string;
    clientSecret: string | null;
    isFree: boolean;
  }> {
    const price = await this.prices.getPrice(input.courseId);
    if (!price) throw new NotFoundException("Course price not found.");
    const normalizedCurrency = price.currency.toLowerCase();

    if (price.isFree) {
      // Free course: skip payment flow.
      return { paymentIntentId: "", clientSecret: null, isFree: true };
    }

    const enrollmentStatus = await this.enrollmentAccess.getEnrollmentStatus(
      input.userId,
      input.courseId,
    );
    if (enrollmentStatus === null) {
      // no enrollment exists, payment may proceed
    } else if (enrollmentStatus === EnrollmentStatus.ACTIVE) {
      throw new ConflictException(
        'Payment is blocked because the user already has an active enrollment for this course.',
      );
    } else if (enrollmentStatus === EnrollmentStatus.PENDING) {
      throw new ConflictException(
        'Payment is blocked because enrollment is already pending for this course.',
      );
    }

    const existingPending = await this.intents.findPendingByUserAndCourse(
      input.userId,
      input.courseId,
    );
    if (existingPending?.providerRef) {
      const remote = await this.stripe.retrievePaymentIntent({
        paymentIntentId: existingPending.providerRef,
      });
      if (
        remote.status === "requires_payment_method" ||
        remote.status === "requires_confirmation" ||
        remote.status === "requires_action" ||
        remote.status === "processing"
      ) {
        return {
          paymentIntentId: existingPending.id,
          clientSecret: remote.clientSecret,
          isFree: false,
        };
      }
    }

    const maxAttempts = Number(
      process.env.PAYMENT_MAX_ATTEMPTS_PER_HOUR ?? "8",
    );
    const attemptsWindowHours = Number(
      process.env.PAYMENT_ATTEMPTS_WINDOW_HOURS ?? "1",
    );
    const attemptsSince = new Date(
      Date.now() - attemptsWindowHours * 60 * 60 * 1000,
    );
    const attempts = await this.prisma.paymentIntent.count({
      where: {
        userId: input.userId,
        createdAt: { gte: attemptsSince },
      },
    });
    if (attempts >= maxAttempts) {
      throw new HttpException(
        "Too many payment attempts. Try again later.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Create local intent first (financial safety: we track our own id as source-of-truth key).
    const created = await this.prisma.paymentIntent.create({
      data: {
        userId: input.userId,
        courseId: input.courseId,
        amount: price.amount,
        currency: normalizedCurrency,
        status: PaymentStatus.CREATED,
        provider: PaymentProvider.stripe,
        expiresAt: new Date(
          Date.now() +
            Number(process.env.PAYMENT_INTENT_EXPIRES_HOURS ?? "24") *
              60 *
              60 *
              1000,
        ),
      },
    });

    const stripePi = await this.stripe.createPaymentIntent({
      amount: price.amount,
      currency: normalizedCurrency,
      metadata: {
        userId: input.userId,
        courseId: input.courseId.toString(),
        paymentIntentId: created.id,
      },
    });

    // Persist providerRef and move to PENDING
    await this.prisma.paymentIntent.update({
      where: { id: created.id },
      data: { providerRef: stripePi.id, status: PaymentStatus.PENDING },
    });

    return {
      paymentIntentId: created.id,
      clientSecret: stripePi.clientSecret,
      isFree: false,
    };
  }
}
