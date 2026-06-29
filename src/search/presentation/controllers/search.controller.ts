import { BadRequestException, Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ApiBaseErrorDto } from '../../../common/http/dto/api-envelope.dto';
import { CategoryEntity } from '../../domain/entities/category.entity';
import { SearchCategoryCoursesUseCase } from '../../application/use-cases/search-category-courses.use-case';
import { SearchCoursesUseCase } from '../../application/use-cases/search-courses.use-case';
import { GetCategoriesUseCase } from '../../application/use-cases/get-categories.use-case';
import { SearchCoursesQueryDto } from '../dtos/search-courses-query.dto';

@ApiTags('Search')
@Controller()
export class SearchController {
  constructor(
    private readonly searchCoursesUseCase: SearchCoursesUseCase,
    private readonly searchCategoryCoursesUseCase: SearchCategoryCoursesUseCase,
    private readonly getCategoriesUseCase: GetCategoriesUseCase,
  ) {}

  @Get('courses/search')
  @ApiOperation({
    summary: 'Search courses',
    description:
      'Course discovery search backed by PostgreSQL full-text search. It uses English dictionaries and prefix matching, but does not support fuzzy matching, typo tolerance, or language-specific stemming outside English.',
  })
  @ApiOkResponse({ description: 'Search results returned.' })
  @ApiBadRequestResponse({ description: 'Invalid query.', type: ApiBaseErrorDto })
  async searchCourses(@Query() query: SearchCoursesQueryDto) {
    return this.searchCoursesUseCase.execute({
      query: query.query ?? query.q,
      language: query.language,
      level: query.level,
      price: query.price ?? this.priceFromIsFree(query.isFree),
      categoryId: query.categoryId
        ? this.parseBigIntId(query.categoryId, 'categoryId')
        : null,
      ratingMin: query.ratingMin,
      cursor: query.cursor,
      limit: query.limit,
      sort: query.sort,
    });
  }

  @Get('categories')
  @ApiOperation({ summary: 'Get active category tree' })
  @ApiOkResponse({ description: 'Category tree returned.' })
  async getCategories() {
    const categories = await this.getCategoriesUseCase.execute();
    return categories.map((category) => this.toCategoryResponse(category));
  }

  @Get('categories/:slug/courses')
  @ApiOperation({
    summary: 'Search courses inside a category',
    description:
      'Includes the selected category and all active descendants in the Search-owned category tree.',
  })
  @ApiParam({ name: 'slug', example: 'backend-development' })
  @ApiOkResponse({ description: 'Category course results returned.' })
  @ApiBadRequestResponse({ description: 'Invalid query.', type: ApiBaseErrorDto })
  async searchCategoryCourses(
    @Param('slug') slug: string,
    @Query() query: SearchCoursesQueryDto,
  ) {
    return this.searchCategoryCoursesUseCase.execute(slug, {
      query: query.query ?? query.q,
      language: query.language,
      level: query.level,
      price: query.price ?? this.priceFromIsFree(query.isFree),
      ratingMin: query.ratingMin,
      cursor: query.cursor,
      limit: query.limit,
      sort: query.sort,
    });
  }

  private parseBigIntId(value: string, fieldName: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${fieldName} must be a numeric string.`);
    }
    return BigInt(value);
  }

  private priceFromIsFree(isFree?: boolean): 'free' | 'paid' | null {
    if (isFree === true) return 'free';
    if (isFree === false) return 'paid';
    return null;
  }

  private toCategoryResponse(category: CategoryEntity) {
    return {
      id: category.id.toString(),
      parentId: category.parentId?.toString() ?? null,
      name: category.name,
      slug: category.slug,
      description: category.description,
      iconUrl: category.iconUrl,
      isActive: category.isActive,
      orderIndex: category.orderIndex,
      children: category.children.map((child) => this.toCategoryResponse(child)),
    };
  }
}
