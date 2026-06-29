import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Transform } from 'class-transformer';
import type {
  CoursePriceFilter,
  CourseSearchSort,
} from '../../application/queries/search-courses.query';

export class SearchCoursesQueryDto {
  @ApiPropertyOptional({
    description:
      'Search text. Uses PostgreSQL full-text search with English dictionaries, prefix matching, and no fuzzy typo tolerance.',
    example: 'nestjs advanced',
  })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({
    description: 'Alias for query text.',
    example: 'nestjs',
  })
  @IsOptional()
  @IsString()
  query?: string;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  language?: string;

  @ApiPropertyOptional({ example: 'ADVANCED' })
  @IsOptional()
  @IsString()
  level?: string;

  @ApiPropertyOptional({ enum: ['free', 'paid'] })
  @IsOptional()
  @IsIn(['free', 'paid'])
  price?: CoursePriceFilter;

  @ApiPropertyOptional({ description: 'Alias for price=free.', example: true })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsIn([true, false])
  isFree?: boolean;

  @ApiPropertyOptional({ example: '42' })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 5, example: 4 })
  @IsOptional()
  @Transform(({ value }) => (value == null ? undefined : Number(value)))
  @Min(0)
  @Max(5)
  ratingMin?: number;

  @ApiPropertyOptional({ example: 'MC42fDEwMQ==' })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 20 })
  @IsOptional()
  @Transform(({ value }) => (value == null ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @ApiPropertyOptional({
    enum: ['relevance', 'newest', 'highest_rated', 'price_asc', 'price_desc'],
    default: 'relevance',
  })
  @IsOptional()
  @IsIn(['relevance', 'newest', 'highest_rated', 'price_asc', 'price_desc'])
  sort?: CourseSearchSort;
}
