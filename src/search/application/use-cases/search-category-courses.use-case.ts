import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  CourseSearchIndexRepository,
} from '../../domain/repositories/course-search-index.repository';
import {
  SearchCoursesQuery,
  SearchCoursesResult,
} from '../queries/search-courses.query';

@Injectable()
export class SearchCategoryCoursesUseCase {
  constructor(
    @Inject(CourseSearchIndexRepository)
    private readonly searchIndex: CourseSearchIndexRepository,
  ) {}

  async execute(
    categorySlug: string,
    query: Omit<SearchCoursesQuery, 'categoryId'>,
  ): Promise<SearchCoursesResult> {
    const limit = query.limit ?? 20;
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new BadRequestException('limit must be an integer between 1 and 50.');
    }

    return this.searchIndex.searchByCategorySlug({
      ...query,
      categorySlug,
      limit,
    });
  }
}
