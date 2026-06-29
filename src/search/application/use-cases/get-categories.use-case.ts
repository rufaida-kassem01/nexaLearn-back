import { Inject, Injectable } from '@nestjs/common';
import { CategoryEntity } from '../../domain/entities/category.entity';
import { CourseSearchIndexRepository } from '../../domain/repositories/course-search-index.repository';

@Injectable()
export class GetCategoriesUseCase {
  constructor(
    @Inject(CourseSearchIndexRepository)
    private readonly searchIndex: CourseSearchIndexRepository,
  ) {}

  async execute(): Promise<CategoryEntity[]> {
    return this.searchIndex.getCategoryTree();
  }
}
