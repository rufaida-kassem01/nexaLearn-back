import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { EnrollmentEntity, EnrollmentStatus } from '../../domain/entities/enrollment.entity';
import { RefundNotAllowedException } from '../../domain/exceptions/enrollment.exceptions';
import {
  COURSE_PROGRESS_READ,
  CourseProgressReadPort,
} from '../ports/course-progress-read.port';

@Injectable()
export class RefundPolicyService {
  constructor(
    @Inject(COURSE_PROGRESS_READ)
    private readonly progress: CourseProgressReadPort,
    private readonly config: ConfigService,
  ) {}

  async assertRefundAllowed(enrollment: EnrollmentEntity, at: Date = new Date()): Promise<void> {
    if (enrollment.status !== EnrollmentStatus.ACTIVE) {
      throw new RefundNotAllowedException('Refund is only available for active enrollments.');
    }

    const maxHours = Number(
      this.config.get<string>('ENROLLMENT_REFUND_MAX_HOURS') ?? '168',
    );
    const anchor = enrollment.activatedAt ?? enrollment.createdAt;
    const elapsedMs = at.getTime() - anchor.getTime();
    if (elapsedMs > maxHours * 3_600_000) {
      throw new RefundNotAllowedException('Refund window has expired for this enrollment.');
    }

    const maxCompletedLessons = Number(
      this.config.get<string>('ENROLLMENT_REFUND_MAX_COMPLETED_LESSONS') ?? '0',
    );
    const completed = await this.progress.getCompletedLessonCount(
      enrollment.userId,
      enrollment.courseId,
    );
    if (completed > maxCompletedLessons) {
      throw new RefundNotAllowedException(
        'Refund is not allowed because the course usage exceeds the configured threshold.',
      );
    }
  }
}
