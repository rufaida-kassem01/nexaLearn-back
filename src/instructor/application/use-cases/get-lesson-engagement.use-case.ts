import { Injectable } from '@nestjs/common';

import { LessonEngagementDto } from '../dtos/analytics.dtos';
import { AnalyticsQueryService } from '../services/analytics.query.service';

@Injectable()
export class GetLessonEngagementUseCase {
  constructor(private readonly analytics: AnalyticsQueryService) {}

  execute(input: { instructorId: bigint; courseId: bigint }): Promise<LessonEngagementDto[]> {
    return this.analytics.getLessonEngagement(input.instructorId, input.courseId);
  }
}
