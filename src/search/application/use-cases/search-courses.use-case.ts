import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  CourseSearchIndexRepository,
} from '../../domain/repositories/course-search-index.repository';
import {
  SearchCoursesQuery,
  SearchCoursesResult,
} from '../queries/search-courses.query';

@Injectable()
export class SearchCoursesUseCase {
  constructor(
    @Inject(CourseSearchIndexRepository)
    private readonly searchIndex: CourseSearchIndexRepository,
  ) {}

  async execute(query: SearchCoursesQuery): Promise<SearchCoursesResult> {
    const limit = query.limit ?? 20;
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new BadRequestException('limit must be an integer between 1 and 50.');
    }
    if (query.ratingMin != null && (query.ratingMin < 0 || query.ratingMin > 5)) {
      throw new BadRequestException('ratingMin must be between 0 and 5.');
    }

    return this.searchIndex.search({ ...query, limit });
  }
}
