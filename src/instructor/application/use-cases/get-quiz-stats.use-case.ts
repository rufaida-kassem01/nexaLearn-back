import { Injectable } from '@nestjs/common';

import { QuizStatsDto } from '../dtos/analytics.dtos';
import { AnalyticsQueryService } from '../services/analytics.query.service';

@Injectable()
export class GetQuizStatsUseCase {
  constructor(private readonly analytics: AnalyticsQueryService) {}

  execute(input: { instructorId: bigint; courseId: bigint }): Promise<QuizStatsDto[]> {
    return this.analytics.getQuizStats(input.instructorId, input.courseId);
  }
}
