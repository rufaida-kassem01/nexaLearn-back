import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { EventsModule } from '../events/events.module';
import { REVIEW_RATING_READ_PORT, REVIEW_REPOSITORY } from './domain/repositories/tokens';
import { PrismaReviewRepository } from './infrastructure/persistence/prisma-review.repository';
import { PrismaReviewRatingReadAdapter } from './infrastructure/persistence/prisma-review-rating-read.adapter';
import { ReviewProjectionHandler } from './infrastructure/events/review-projection.handler';
import { ReviewFlagProjectionHandler } from './infrastructure/events/review-flag-projection.handler';
import { CreateReviewUseCase } from './application/use-cases/create-review.use-case';
import { UpdateReviewUseCase } from './application/use-cases/update-review.use-case';
import { DeleteReviewUseCase } from './application/use-cases/delete-review.use-case';
import { GetCourseReviewsUseCase } from './application/use-cases/get-course-reviews.use-case';
import { FlagReviewUseCase } from './application/use-cases/flag-review.use-case';
import { RecalculateCourseRatingUseCase } from './application/use-cases/recalculate-course-rating.use-case';
import { ReviewsController } from './presentation/reviews.controller';

@Module({
  imports: [PrismaModule, AuthModule, EnrollmentModule, EventsModule],
  controllers: [ReviewsController],
  providers: [
    PrismaReviewRepository,
    { provide: REVIEW_REPOSITORY, useExisting: PrismaReviewRepository },
    PrismaReviewRatingReadAdapter,
    { provide: REVIEW_RATING_READ_PORT, useExisting: PrismaReviewRatingReadAdapter },
    CreateReviewUseCase,
    UpdateReviewUseCase,
    DeleteReviewUseCase,
    GetCourseReviewsUseCase,
    FlagReviewUseCase,
    RecalculateCourseRatingUseCase,
    ReviewProjectionHandler,
    ReviewFlagProjectionHandler,
  ],
  exports: [RecalculateCourseRatingUseCase],
})
export class ReviewsModule {}
