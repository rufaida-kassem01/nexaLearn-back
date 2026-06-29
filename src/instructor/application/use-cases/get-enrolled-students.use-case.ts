import { Injectable } from '@nestjs/common';

import { PaginatedStudentsDto } from '../dtos/analytics.dtos';
import { AnalyticsQueryService } from '../services/analytics.query.service';

@Injectable()
export class GetEnrolledStudentsUseCase {
  constructor(private readonly analytics: AnalyticsQueryService) {}

  execute(input: {
    instructorId: bigint;
    courseId: bigint;
    cursor?: string;
    limit?: number;
  }): Promise<PaginatedStudentsDto> {
    return this.analytics.getEnrolledStudents(
      input.instructorId,
      input.courseId,
      input.cursor,
      input.limit,
    );
  }
}
