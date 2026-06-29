import { Injectable } from '@nestjs/common';

import { CourseDetailAnalyticsDto } from '../dtos/analytics.dtos';
import { AnalyticsQueryService } from '../services/analytics.query.service';

@Injectable()
export class GetCourseDetailAnalyticsUseCase {
  constructor(private readonly analytics: AnalyticsQueryService) {}

  execute(input: {
    instructorId: bigint;
    courseId: bigint;
    dateFilter?: { from: Date; to: Date };
  }): Promise<CourseDetailAnalyticsDto> {
    // Ownership is asserted inside the query service (404 when not owned).
    return this.analytics.getCourseDetailAnalytics(
      input.instructorId,
      input.courseId,
      input.dateFilter,
    );
  }
}
