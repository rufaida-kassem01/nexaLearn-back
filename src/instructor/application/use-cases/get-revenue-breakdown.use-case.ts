import { Injectable } from '@nestjs/common';

import { RevenueBreakdownDto } from '../dtos/analytics.dtos';
import { AnalyticsQueryService } from '../services/analytics.query.service';

@Injectable()
export class GetRevenueBreakdownUseCase {
  constructor(private readonly analytics: AnalyticsQueryService) {}

  execute(input: {
    instructorId: bigint;
    courseId: bigint;
    year?: number;
  }): Promise<RevenueBreakdownDto> {
    return this.analytics.getRevenueBreakdown(input.instructorId, input.courseId, input.year);
  }
}
