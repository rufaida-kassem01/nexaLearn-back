import { Injectable } from '@nestjs/common';

import { CourseSummaryDto } from '../dtos/analytics.dtos';
import { AnalyticsQueryService } from '../services/analytics.query.service';

@Injectable()
export class GetCourseSummariesUseCase {
  constructor(private readonly analytics: AnalyticsQueryService) {}

  execute(input: { instructorId: bigint }): Promise<CourseSummaryDto[]> {
    return this.analytics.getCourseSummaries(input.instructorId);
  }
}
