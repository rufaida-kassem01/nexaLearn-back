import { Inject, Injectable } from '@nestjs/common';
import { CourseSearchIndexRepository } from '../../domain/repositories/course-search-index.repository';

@Injectable()
export class DeleteCategoryUseCase {
  constructor(
    @Inject(CourseSearchIndexRepository)
    private readonly searchIndex: CourseSearchIndexRepository,
  ) {}

  async execute(id: bigint): Promise<void> {
    await this.searchIndex.deactivateCategoryTree(id);
  }
}
