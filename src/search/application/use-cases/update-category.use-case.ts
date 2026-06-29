import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CategoryEntity } from '../../domain/entities/category.entity';
import {
  CourseSearchIndexRepository,
  UpdateCategoryInput,
} from '../../domain/repositories/course-search-index.repository';
import { generateSlug } from './create-category.use-case';

@Injectable()
export class UpdateCategoryUseCase {
  constructor(
    @Inject(CourseSearchIndexRepository)
    private readonly searchIndex: CourseSearchIndexRepository,
  ) {}

  async execute(id: bigint, input: UpdateCategoryInput): Promise<CategoryEntity> {
    const next: UpdateCategoryInput = { ...input };

    if (input.slug !== undefined && input.slug !== null) {
      const slug = generateSlug(input.slug);
      if (await this.searchIndex.slugExists(slug, id)) {
        throw new ConflictException('Category slug already exists.');
      }
      next.slug = slug;
    } else if (input.name && input.slug === undefined) {
      const slug = generateSlug(input.name);
      if (!(await this.searchIndex.slugExists(slug, id))) {
        next.slug = slug;
      }
    }

    try {
      return await this.searchIndex.updateCategory(id, next);
    } catch {
      throw new NotFoundException('Category not found.');
    }
  }
}
