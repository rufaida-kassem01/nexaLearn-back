import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { CategoryEntity } from '../../domain/entities/category.entity';
import {
  CourseSearchIndexRepository,
  CreateCategoryInput,
} from '../../domain/repositories/course-search-index.repository';

@Injectable()
export class CreateCategoryUseCase {
  constructor(
    @Inject(CourseSearchIndexRepository)
    private readonly searchIndex: CourseSearchIndexRepository,
  ) {}

  async execute(input: CreateCategoryInput): Promise<CategoryEntity> {
    const slug = input.slug
      ? generateSlug(input.slug)
      : await this.ensureUniqueSlug(generateSlug(input.name));

    if (input.slug && (await this.searchIndex.slugExists(slug))) {
      throw new ConflictException('Category slug already exists.');
    }

    return this.searchIndex.createCategory({ ...input, slug });
  }

  private async ensureUniqueSlug(base: string): Promise<string> {
    let slug = base || 'category';
    let counter = 0;

    while (await this.searchIndex.slugExists(slug)) {
      counter += 1;
      slug = `${base || 'category'}-${counter}`;
    }

    return slug;
  }
}

export function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
