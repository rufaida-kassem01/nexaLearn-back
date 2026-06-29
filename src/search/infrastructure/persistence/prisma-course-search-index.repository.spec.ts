import { PrismaCourseSearchIndexRepository } from './prisma-course-search-index.repository';

type RawCall = {
  strings: readonly string[];
  values: unknown[];
  sql: string;
};

const rows = [
  row({
    course_id: 1n,
    title: 'NestJS Advanced Patterns',
    description: 'Architecture for production APIs',
    level: 'ADVANCED',
    price_in_cents: 1999,
    rating_avg: 4.2,
    rank_score: 0.91,
    published_at: new Date('2026-01-01T00:00:00.000Z'),
  }),
  row({
    course_id: 2n,
    title: 'Clean Backend Design',
    description: 'NestJS modules and dependency injection',
    level: 'BEGINNER',
    price_in_cents: 0,
    rating_avg: 4.8,
    rank_score: 0.83,
    published_at: new Date('2026-02-01T00:00:00.000Z'),
  }),
  row({
    course_id: 3n,
    title: 'TypeScript Foundations',
    description: 'Beginner-friendly language basics',
    level: 'BEGINNER',
    price_in_cents: 999,
    rating_avg: 4.9,
    rank_score: 0.7,
    published_at: new Date('2026-03-01T00:00:00.000Z'),
  }),
];

describe(PrismaCourseSearchIndexRepository.name, () => {
  let prisma: {
    $queryRaw: jest.Mock;
    courseSearchIndex: { upsert: jest.Mock; updateMany: jest.Mock };
    searchInstructor: { findUnique: jest.Mock };
    searchCategory: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      count: jest.Mock;
    };
  };
  let repository: PrismaCourseSearchIndexRepository;
  let calls: RawCall[];

  beforeEach(() => {
    calls = [];
    prisma = {
      $queryRaw: jest.fn(async (template: TemplateStringsArray, ...values: unknown[]) => {
        const sql = renderSql(template, values);
        calls.push({ strings: template, values, sql });
        if (/COUNT\(\*\)/i.test(sql)) {
          return [{ total: rows.length }];
        }
        return rows;
      }),
      courseSearchIndex: { upsert: jest.fn(), updateMany: jest.fn() },
      searchInstructor: { findUnique: jest.fn() },
      searchCategory: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        count: jest.fn(),
      },
    };
    repository = new PrismaCourseSearchIndexRepository(prisma as any);
  });

  it('matches a text query against title', async () => {
    prisma.$queryRaw.mockImplementationOnce(async (template, ...values) => {
      calls.push({ strings: template, values, sql: renderSql(template, values) });
      return [rows[0]];
    }).mockResolvedValueOnce([{ total: 1 }]);

    const result = await repository.search({ query: 'nestjs advanced' });

    expect(result.results).toHaveLength(1);
    expect(result.results[0].title).toContain('NestJS');
    expect(firstSelect().sql).toContain('search_vector @@ to_tsquery');
    expect(firstSelect().sql).toContain('nestjs:* & advanced:*');
  });

  it('matches a text query against description', async () => {
    prisma.$queryRaw.mockImplementationOnce(async (template, ...values) => {
      calls.push({ strings: template, values, sql: renderSql(template, values) });
      return [rows[1]];
    }).mockResolvedValueOnce([{ total: 1 }]);

    const result = await repository.search({ query: 'dependency injection' });

    expect(result.results[0].description).toContain('dependency injection');
    expect(firstSelect().sql).toContain('dependency:* & injection:*');
  });

  it('filters free courses', async () => {
    prisma.$queryRaw.mockImplementationOnce(async (template, ...values) => {
      calls.push({ strings: template, values, sql: renderSql(template, values) });
      return rows.filter((item) => item.price_in_cents === 0);
    }).mockResolvedValueOnce([{ total: 1 }]);

    const result = await repository.search({ price: 'free' });

    expect(result.results).toHaveLength(1);
    expect(result.results.every((course) => course.isFree)).toBe(true);
    expect(firstSelect().sql).toContain('price_in_cents = 0');
    expect(firstSelect().sql).toContain("status = 'PUBLISHED'");
    expect(firstSelect().sql).toContain('is_deleted = false');
  });

  it('filters beginner courses', async () => {
    prisma.$queryRaw.mockImplementationOnce(async (template, ...values) => {
      calls.push({ strings: template, values, sql: renderSql(template, values) });
      return rows.filter((item) => item.level === 'BEGINNER');
    }).mockResolvedValueOnce([{ total: 2 }]);

    const result = await repository.search({ level: 'BEGINNER' });

    expect(result.results.every((course) => course.level === 'BEGINNER')).toBe(true);
    expect(firstSelect().sql).toContain('level =');
    expect(firstSelect().sql).toContain('BEGINNER');
  });

  it('sorts newest by publishedAt first', async () => {
    prisma.$queryRaw.mockImplementationOnce(async (template, ...values) => {
      calls.push({ strings: template, values, sql: renderSql(template, values) });
      return [...rows].sort(
        (a, b) => b.published_at!.getTime() - a.published_at!.getTime(),
      );
    }).mockResolvedValueOnce([{ total: 3 }]);

    const result = await repository.search({ sort: 'newest' });

    expect(result.results[0].courseId).toBe('3');
    expect(firstSelect().sql).toContain('published_at DESC NULLS LAST');
  });

  it('sorts highest rated first', async () => {
    prisma.$queryRaw.mockImplementationOnce(async (template, ...values) => {
      calls.push({ strings: template, values, sql: renderSql(template, values) });
      return [...rows].sort((a, b) => Number(b.rating_avg) - Number(a.rating_avg));
    }).mockResolvedValueOnce([{ total: 3 }]);

    const result = await repository.search({ sort: 'highest_rated' });

    expect(result.results[0].ratingAvg).toBe(4.9);
    expect(firstSelect().sql).toContain('rating_avg DESC NULLS LAST');
  });

  it('returns the correct cursor-paginated slice', async () => {
    prisma.$queryRaw.mockImplementationOnce(async (template, ...values) => {
      calls.push({ strings: template, values, sql: renderSql(template, values) });
      return rows.slice(0, 3);
    }).mockResolvedValueOnce([{ total: 3 }]);

    const result = await repository.search({ limit: 2 });

    expect(result.results.map((course) => course.courseId)).toEqual(['1', '2']);
    expect(result.nextCursor).toBe(rows[1].course_id.toString());
  });

  function firstSelect(): RawCall {
    return calls[0];
  }
});

function row(overrides: Partial<{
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
  rating_avg: number | null;
  thumbnail_url: string | null;
  status: string;
  is_deleted: boolean;
  rank_score: number;
  published_at: Date | null;
}>) {
  return {
    course_id: 1n,
    title: 'Course',
    description: null,
    instructor_id: 10n,
    instructor_name: 'Ada Lovelace',
    category_id: 20n,
    category_name: 'Backend',
    language: 'en',
    level: 'BEGINNER',
    price_in_cents: 0,
    enrollment_count: 0,
    rating_avg: 0,
    thumbnail_url: null,
    status: 'PUBLISHED',
    is_deleted: false,
    rank_score: 0,
    published_at: null,
    ...overrides,
  };
}

function renderSql(strings: readonly string[], values: unknown[]): string {
  return strings.reduce((acc, part, index) => {
    const value = index < values.length ? renderSqlValue(values[index]) : '';
    return `${acc}${part}${value}`;
  }, '');
}

function renderSqlValue(value: unknown): string {
  if (value == null) return String(value);
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  if (Array.isArray(value)) return value.map(renderSqlValue).join(', ');
  if (typeof value === 'object' && 'strings' in value && 'values' in value) {
    const fragment = value as { strings: readonly string[]; values: unknown[] };
    return renderSql(fragment.strings, fragment.values);
  }
  return String(value);
}
