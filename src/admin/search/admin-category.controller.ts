import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { AdminRoleGuard } from '../../instructor/presentation/guards/admin-role.guard';
import { CategoryEntity } from '../../search/domain/entities/category.entity';
import { CreateCategoryUseCase } from '../../search/application/use-cases/create-category.use-case';
import { DeleteCategoryUseCase } from '../../search/application/use-cases/delete-category.use-case';
import { UpdateCategoryUseCase } from '../../search/application/use-cases/update-category.use-case';
import {
  CreateCategoryRequestDto,
  UpdateCategoryRequestDto,
} from '../../search/presentation/dtos/category.request';

@ApiTags('Admin / Search Categories')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminRoleGuard)
@Controller('admin/search/categories')
export class AdminCategoryController {
  constructor(
    private readonly createCategoryUseCase: CreateCategoryUseCase,
    private readonly updateCategoryUseCase: UpdateCategoryUseCase,
    private readonly deleteCategoryUseCase: DeleteCategoryUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a discovery category' })
  @ApiCreatedResponse({ description: 'Category created.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Not an admin.' })
  async create(@Body() dto: CreateCategoryRequestDto) {
    const category = await this.createCategoryUseCase.execute({
      parentId: dto.parentId ? this.parseBigIntId(dto.parentId, 'parentId') : null,
      name: dto.name,
      slug: dto.slug,
      description: dto.description ?? null,
      iconUrl: dto.iconUrl ?? null,
      orderIndex: dto.orderIndex ?? 0,
    });
    return this.toCategoryResponse(category);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a discovery category' })
  @ApiParam({ name: 'id', example: '10' })
  @ApiOkResponse({ description: 'Category updated.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Not an admin.' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryRequestDto,
  ) {
    const category = await this.updateCategoryUseCase.execute(this.parseBigIntId(id, 'id'), {
      parentId:
        dto.parentId === undefined || dto.parentId === null
          ? dto.parentId
          : this.parseBigIntId(dto.parentId, 'parentId'),
      name: dto.name,
      slug: dto.slug,
      description: dto.description,
      iconUrl: dto.iconUrl,
      isActive: dto.isActive,
      orderIndex: dto.orderIndex,
    });
    return this.toCategoryResponse(category);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Deactivate a discovery category subtree',
    description:
      'Aggregate-aware delete: deactivates the selected category and descendants without relying on database cascade deletion.',
  })
  @ApiParam({ name: 'id', example: '10' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.' })
  @ApiForbiddenResponse({ description: 'Not an admin.' })
  async delete(@Param('id') id: string) {
    await this.deleteCategoryUseCase.execute(this.parseBigIntId(id, 'id'));
  }

  private parseBigIntId(value: string, fieldName: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${fieldName} must be a numeric string.`);
    }
    return BigInt(value);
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
