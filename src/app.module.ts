import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule, seconds } from '@nestjs/throttler';
import Redis from 'ioredis';
import { AiPipelineModule } from './ai-pipeline/ai-pipeline.module';
import { AdminModule } from './admin/admin.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { InternalController } from './app/internal.controller';
import { AssessmentModule } from './assessment/assessment.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CertificatesModule } from './certificates/certificates.module';
import { CoursesModule } from './courses/courses.module';
import { DiscussionModule } from './discussion/discussion.module';
import { EventsModule } from './events/events.module';
import { EnrollmentModule } from './enrollment/enrollment.module';
import { InstructorModule } from './instructor/instructor.module';
import { MediaModule } from './media/media.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProgressModule } from './progress/progress.module';
import { ReviewsModule } from './reviews/reviews.module';
import { SearchModule } from './search/search.module';
import { StreakModule } from './streak/streak.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const redisUrl = config.get<string>('REDIS_URL');
        const throttlerConfig = {
          throttlers: [
            {
              limit: 10,
              ttl: seconds(60),
            },
          ],
        };

        // Only use Redis storage if REDIS_URL is configured
        if (redisUrl) {
          (throttlerConfig as any).storage = new ThrottlerStorageRedisService(redisUrl);
        }
        // Otherwise use default in-memory storage

        return throttlerConfig;
      },
    }),
    PrismaModule,
    EventsModule,
    AuditModule,
    AdminModule,
    AuthModule,
    InstructorModule,
    EnrollmentModule,
    CoursesModule,
    SearchModule,
    ProgressModule,
    StreakModule,
    CertificatesModule,
    PaymentsModule,
    ReviewsModule,
    NotificationsModule,
    MediaModule,
    AssessmentModule,
    DiscussionModule,
    AiPipelineModule,
  ],
  controllers: [AppController, InternalController],
  providers: [AppService],
})
export class AppModule {}
