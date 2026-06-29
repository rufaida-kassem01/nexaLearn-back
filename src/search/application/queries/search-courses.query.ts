export type CoursePriceFilter = 'free' | 'paid';

export type CourseSearchSort =
  | 'relevance'
  | 'newest'
  | 'highest_rated'
  | 'price_asc'
  | 'price_desc';

export type SearchCoursesQuery = {
  query?: string | null;
  language?: string | null;
  level?: string | null;
  price?: CoursePriceFilter | null;
  categoryId?: bigint | null;
  ratingMin?: number | null;
  cursor?: string | null;
  limit?: number | null;
  sort?: CourseSearchSort | null;
};

export type CourseSearchResultDto = {
  courseId: string;
  title: string;
  description: string | null;
  instructorId: string;
  instructorName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  language: string;
  level: string;
  isFree: boolean;
  priceInCents: number;
  enrollmentCount: number;
  ratingAvg: number | null;
  thumbnailUrl: string | null;
  rankScore: number;
  publishedAt: Date | null;
};

export type SearchCoursesResult = {
  results: CourseSearchResultDto[];
  nextCursor: string | null;
  total: number;
};
