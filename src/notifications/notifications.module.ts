import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { EventsModule } from '../events/events.module';
import { NOTIFICATION_EMAIL_ADAPTER } from './application/ports/notification-email.adapter';
import { ResendNotificationEmailAdapter } from './infrastructure/email/resend-notification-email.adapter';
import { ReviewNotificationHandler } from './infrastructure/events/review-notification.handler';
import { CertificateNotificationHandler } from './infrastructure/events/certificate-notification.handler';
import { DiscussionNotificationHandler } from './infrastructure/events/discussion-notification.handler';
import { DailyInstructorQuestionDigestJob } from './application/jobs/daily-instructor-question-digest.job';
import { NotificationsController } from './presentation/notifications.controller';

@Module({
  imports: [PrismaModule, EventsModule],
  controllers: [NotificationsController],
  providers: [
    { provide: NOTIFICATION_EMAIL_ADAPTER, useClass: ResendNotificationEmailAdapter },
    ReviewNotificationHandler,
    CertificateNotificationHandler,
    DiscussionNotificationHandler,
    DailyInstructorQuestionDigestJob,
  ],
})
export class NotificationsModule {}
