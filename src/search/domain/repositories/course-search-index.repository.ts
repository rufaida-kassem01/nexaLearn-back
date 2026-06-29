import { CategoryEntity } from '../entities/category.entity';
import {
  CourseSearchResultDto,
  SearchCoursesQuery,
  SearchCoursesResult,
} from '../../application/queries/search-courses.query';
import { CourseIndexSourceRecord } from '../../application/ports/course-index-source.port';

export type CreateCategoryInput = {
  parentId?: bigint | null;
  name: string;
  slug?: string | null;
  description?: string | null;
  iconUrl?: string | null;
  orderIndex?: number | null;
};

export type UpdateCategoryInput = {
  parentId?: bigint | null;
  name?: string;
  slug?: string | null;
  description?: string | null;
  iconUrl?: string | null;
  isActive?: boolean;
  orderIndex?: number;
};

export type CategoryCoursesQuery = Omit<SearchCoursesQuery, 'categoryId'> & {
  categorySlug: string;
};

export type CourseSearchIndexUpsertInput = CourseIndexSourceRecord & {
  instructorName: string | null;
  categoryName: string | null;
  isActive: boolean;
};

export abstract class CourseSearchIndexRepository {
  abstract runInTransaction<T>(
    work: (tx: unknown) => Promise<T>,
  ): Promise<T>;

  abstract tryBeginProjectionEvent(
    tx: unknown,
    eventId: string,
    handlerName: string,
  ): Promise<boolean>;

  abstract search(query: SearchCoursesQuery): Promise<SearchCoursesResult>;

  abstract searchByCategorySlug(
    query: CategoryCoursesQuery,
  ): Promise<SearchCoursesResult>;

  abstract upsertCourse(
    input: CourseSearchIndexUpsertInput,
    tx?: unknown,
  ): Promise<void>;

  abstract incrementEnrollmentCount(courseId: bigint): Promise<void>;

  abstract findInstructorName(userId: bigint): Promise<string | null>;

  abstract findCategoryName(categoryId: bigint | null): Promise<string | null>;

  abstract findCategoryBySlug(slug: string): Promise<CategoryEntity | null>;

  abstract getCategoryTree(): Promise<CategoryEntity[]>;

  abstract createCategory(input: CreateCategoryInput): Promise<CategoryEntity>;

  abstract updateCategory(
    id: bigint,
    input: UpdateCategoryInput,
  ): Promise<CategoryEntity>;

  abstract deactivateCategoryTree(id: bigint): Promise<void>;

  abstract slugExists(slug: string, exceptId?: bigint): Promise<boolean>;
}

export type { CourseSearchResultDto };
