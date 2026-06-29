import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import { CategoryEntity } from '../../domain/entities/category.entity';
import {
  CategoryCoursesQuery,
  CourseSearchIndexRepository,
  CourseSearchIndexUpsertInput,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '../../domain/repositories/course-search-index.repository';
import {
  CourseSearchResultDto,
  SearchCoursesQuery,
  SearchCoursesResult,
} from '../../application/queries/search-courses.query';

type SearchRow = {
  course_id: bigint;
  title: string;
  description: string | null;
  instructor_id: bigint;
  instructor_name: string | null;
  category_id: bigint | null;
  category_name: string | null;
  language: string;
  level: string;
  price_in_cents: number;
  enrollment_count: number;
  rating_avg: Prisma.Decimal | number | null;
  thumbnail_url: string | null;
  status: string;
  is_deleted: boolean;
  rank_score: number;
  published_at: Date | null;
};

type CountRow = { total: bigint | number };

@Injectable()
export class PrismaCourseSearchIndexRepository extends CourseSearchIndexRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async tryBeginProjectionEvent(
    tx: Prisma.TransactionClient,
    eventId: string,
    handlerName: string,
  ): Promise<boolean> {
    return tryBeginProjectionEvent({ tx, eventId, handlerName });
  }

  async search(query: SearchCoursesQuery): Promise<SearchCoursesResult> {
    return this.searchInternal(query);
  }

  async searchByCategorySlug(
    query: CategoryCoursesQuery,
  ): Promise<SearchCoursesResult> {
    const category = await this.prisma.searchCategory.findUnique({
      where: { slug: query.categorySlug },
    });
    if (!category || !category.isActive) {
      return { results: [], nextCursor: null, total: 0 };
    }

    return this.searchInternal({
      ...query,
      categoryId: category.id,
    });
  }

  async upsertCourse(
    input: CourseSearchIndexUpsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    await db.courseSearchIndex.upsert({
      where: { courseId: input.courseId },
      create: {
        courseId: input.courseId,
        title: input.title,
        description: input.description,
        instructorId: input.instructorId,
        instructorName: input.instructorName,
        categoryId: input.categoryId,
        categoryName: input.categoryName,
        language: input.language,
        level: input.level,
        priceInCents: input.priceInCents,
        enrollmentCount: input.enrollmentCount,
        ratingAvg: input.ratingAvg,
        thumbnailUrl: input.thumbnailUrl,
        status: input.status,
        isDeleted: input.isDeleted,
        isActive: input.isActive,
        publishedAt: input.publishedAt,
      },
      update: {
        title: input.title,
        description: input.description,
        instructorId: input.instructorId,
        instructorName: input.instructorName,
        categoryId: input.categoryId,
        categoryName: input.categoryName,
        language: input.language,
        level: input.level,
        priceInCents: input.priceInCents,
        enrollmentCount: input.enrollmentCount,
        ratingAvg: input.ratingAvg,
        thumbnailUrl: input.thumbnailUrl,
        status: input.status,
        isDeleted: input.isDeleted,
        isActive: input.isActive,
        publishedAt: input.publishedAt,
      },
    });
  }

  async incrementEnrollmentCount(courseId: bigint): Promise<void> {
    await this.prisma.courseSearchIndex.updateMany({
      where: { courseId },
      data: { enrollmentCount: { increment: 1 } },
    });
  }

  async findInstructorName(userId: bigint): Promise<string | null> {
    const instructor = await this.prisma.searchInstructor.findUnique({
      where: { userId },
    });
    return instructor?.displayName ?? null;
  }

  async findCategoryName(categoryId: bigint | null): Promise<string | null> {
    if (categoryId == null) return null;
    const category = await this.prisma.searchCategory.findUnique({
      where: { id: categoryId },
    });
    return category?.name ?? null;
  }

  async findCategoryBySlug(slug: string): Promise<CategoryEntity | null> {
    const category = await this.prisma.searchCategory.findUnique({
      where: { slug },
    });
    return category ? this.toCategoryEntity(category) : null;
  }

  async getCategoryTree(): Promise<CategoryEntity[]> {
    const rows = await this.prisma.searchCategory.findMany({
      where: { isActive: true },
      orderBy: [{ orderIndex: 'asc' }, { name: 'asc' }],
    });
    const byId = new Map<bigint, CategoryEntity>();
    for (const row of rows) {
      byId.set(row.id, this.toCategoryEntity(row, []));
    }

    const roots: CategoryEntity[] = [];
    for (const row of rows) {
      const entity = byId.get(row.id);
      if (!entity) continue;
      if (row.parentId == null) {
        roots.push(entity);
        continue;
      }
      const parent = byId.get(row.parentId);
      if (parent) parent.children.push(entity);
      else roots.push(entity);
    }

    return roots;
  }

  async createCategory(input: CreateCategoryInput): Promise<CategoryEntity> {
    const category = await this.prisma.searchCategory.create({
      data: {
        parentId: input.parentId ?? null,
        name: input.name,
        slug: input.slug ?? input.name,
        description: input.description ?? null,
        iconUrl: input.iconUrl ?? null,
        orderIndex: input.orderIndex ?? 0,
        isActive: true,
      },
    });
    return this.toCategoryEntity(category);
  }

  async updateCategory(
    id: bigint,
    input: UpdateCategoryInput,
  ): Promise<CategoryEntity> {
    const category = await this.prisma.searchCategory.update({
      where: { id },
      data: {
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.slug !== undefined && input.slug !== null
          ? { slug: input.slug }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.iconUrl !== undefined ? { iconUrl: input.iconUrl } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.orderIndex !== undefined
          ? { orderIndex: input.orderIndex }
          : {}),
      },
    });
    return this.toCategoryEntity(category);
  }

  async deactivateCategoryTree(id: bigint): Promise<void> {
    const rows = await this.prisma.$queryRaw<Array<{ id: bigint }>>`
      WITH RECURSIVE category_tree AS (
        SELECT id
        FROM search_categories
        WHERE id = ${id}
        UNION ALL
        SELECT c.id
        FROM search_categories c
        JOIN category_tree ct ON c.parent_id = ct.id
      )
      SELECT id FROM category_tree
    `;

    if (rows.length === 0) {
      throw new NotFoundException('Category not found.');
    }

    await this.prisma.searchCategory.updateMany({
      where: { id: { in: rows.map((row) => row.id) } },
      data: { isActive: false },
    });
  }

  async slugExists(slug: string, exceptId?: bigint): Promise<boolean> {
    const count = await this.prisma.searchCategory.count({
      where: {
        slug,
        ...(exceptId != null ? { id: { not: exceptId } } : {}),
      },
    });
    return count > 0;
  }

  private async searchInternal(
    query: SearchCoursesQuery,
  ): Promise<SearchCoursesResult> {
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 50);
    const tsQuery = this.buildTsQuery(query.query);
    const filters = this.buildWhere(query, tsQuery);
    const rankExpression = this.buildRankExpression(tsQuery);
    const orderBy = this.buildOrderBy(query.sort);
    const cursor = this.decodeCursor(query.cursor);
    const cursorClause = cursor
      ? Prisma.sql`AND course_id < ${cursor}`
      : Prisma.empty;

    const rows = await this.prisma.$queryRaw<SearchRow[]>`
      SELECT
        course_id,
        title,
        description,
        instructor_id,
        instructor_name,
        category_id,
        category_name,
        language,
        level,
        price_in_cents,
        enrollment_count,
        rating_avg,
        thumbnail_url,
        status,
        is_deleted,
        ${rankExpression} AS rank_score,
        published_at
      FROM course_search_index
      ${filters.where}
      ${cursorClause}
      ${orderBy}
      LIMIT ${limit + 1}
    `;

    const countRows = await this.prisma.$queryRaw<CountRow[]>`
      SELECT COUNT(*) AS total
      FROM course_search_index
      ${filters.where}
    `;

    const pageRows = rows.slice(0, limit);
    const results = pageRows.map((row) => this.toSearchResult(row));
    const nextCursor =
      rows.length > limit && pageRows.length > 0
        ? this.encodeCursor(
            pageRows[pageRows.length - 1].course_id,
          )
        : null;

    return {
      results,
      nextCursor,
      total: Number(countRows[0]?.total ?? 0),
    };
  }

  private buildWhere(
    query: SearchCoursesQuery,
    tsQuery: string | null,
  ): { where: Prisma.Sql } {
    const clauses: Prisma.Sql[] = [
      Prisma.sql`is_active = true`,
      Prisma.sql`status = 'PUBLISHED'`,
      Prisma.sql`is_deleted = false`,
    ];

    if (tsQuery) {
      clauses.push(Prisma.sql`search_vector @@ to_tsquery('english', ${tsQuery})`);
    }
    if (query.language) {
      clauses.push(Prisma.sql`language = ${query.language}`);
    }
    if (query.level) {
      clauses.push(Prisma.sql`level = ${query.level}`);
    }
    if (query.price === 'free') {
      clauses.push(Prisma.sql`price_in_cents = 0`);
    } else if (query.price === 'paid') {
      clauses.push(Prisma.sql`price_in_cents > 0`);
    }
    if (query.categoryId != null) {
      clauses.push(Prisma.sql`
        category_id IN (
          WITH RECURSIVE category_tree AS (
            SELECT id FROM search_categories WHERE id = ${query.categoryId}
            UNION ALL
            SELECT c.id
            FROM search_categories c
            JOIN category_tree ct ON c.parent_id = ct.id
          )
          SELECT id FROM category_tree
        )
      `);
    }
    if (query.ratingMin != null) {
      clauses.push(Prisma.sql`COALESCE(rating_avg, 0) >= ${query.ratingMin}`);
    }

    return {
      where: Prisma.sql`WHERE ${Prisma.join(clauses, ' AND ')}`,
    };
  }

  private buildRankExpression(tsQuery: string | null): Prisma.Sql {
    if (!tsQuery) {
      return Prisma.sql`LEAST(LOG(2, COALESCE(enrollment_count, 0) + 1) / 10.0, 1.0)`;
    }

    const textRank = Prisma.sql`ts_rank(search_vector, to_tsquery('english', ${tsQuery}), 32)`;

    return Prisma.sql`(
      ${textRank} * 0.5 +
      LEAST(LOG(2, COALESCE(enrollment_count, 0) + 1) / 10.0, 1.0) * 0.3 +
      COALESCE(rating_avg, 0) / 5.0 * 0.2
    )`;
  }

  private buildOrderBy(sort?: SearchCoursesQuery['sort'] | null): Prisma.Sql {
    if (sort === 'newest') {
      return Prisma.sql`ORDER BY published_at DESC NULLS LAST, course_id DESC`;
    }
    if (sort === 'highest_rated') {
      return Prisma.sql`ORDER BY rating_avg DESC NULLS LAST, course_id DESC`;
    }
    if (sort === 'price_asc') {
      return Prisma.sql`ORDER BY price_in_cents ASC, course_id DESC`;
    }
    if (sort === 'price_desc') {
      return Prisma.sql`ORDER BY price_in_cents DESC, course_id DESC`;
    }
    return Prisma.sql`ORDER BY rank_score DESC, course_id DESC`;
  }

  private buildTsQuery(userQuery?: string | null): string | null {
    const value = (userQuery ?? '').trim();
    if (!value) return null;

    const tokens = value
      .split(/\s+/)
      .map((token) => token.replace(/[^\w]/g, ''))
      .filter((token) => token.length > 0)
      .map((token) => `${token}:*`);

    return tokens.length ? tokens.join(' & ') : null;
  }

  private encodeCursor(courseId: bigint): string {
    return courseId.toString();
  }

  private decodeCursor(cursor?: string | null): bigint | null {
    if (!cursor) return null;
    try {
      return BigInt(cursor);
    } catch {
      return null;
    }
  }

  private toSearchResult(row: SearchRow): CourseSearchResultDto {
    return {
      courseId: row.course_id.toString(),
      title: row.title,
      description: row.description,
      instructorId: row.instructor_id.toString(),
      instructorName: row.instructor_name,
      categoryId: row.category_id?.toString() ?? null,
      categoryName: row.category_name,
      language: row.language,
      level: row.level,
      isFree: row.price_in_cents === 0,
      priceInCents: row.price_in_cents,
      enrollmentCount: row.enrollment_count,
      ratingAvg: row.rating_avg == null ? null : Number(row.rating_avg),
      thumbnailUrl: row.thumbnail_url,
      rankScore: Number(row.rank_score),
      publishedAt: row.published_at,
    };
  }

  private toCategoryEntity(
    row: {
      id: bigint;
      parentId: bigint | null;
      name: string;
      slug: string;
      description: string | null;
      iconUrl: string | null;
      isActive: boolean;
      orderIndex: number;
    },
    children: CategoryEntity[] = [],
  ): CategoryEntity {
    return new CategoryEntity({
      id: row.id,
      parentId: row.parentId,
      name: row.name,
      slug: row.slug,
      description: row.description,
      iconUrl: row.iconUrl,
      isActive: row.isActive,
      orderIndex: row.orderIndex,
      children,
    });
  }
}
