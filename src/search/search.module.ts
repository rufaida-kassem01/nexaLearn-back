import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CourseIndexSourcePort } from './application/ports/course-index-source.port';
import { CreateCategoryUseCase } from './application/use-cases/create-category.use-case';
import { DeleteCategoryUseCase } from './application/use-cases/delete-category.use-case';
import { GetCategoriesUseCase } from './application/use-cases/get-categories.use-case';
import { IndexCourseUseCase } from './application/use-cases/index-course.use-case';
import { SearchCategoryCoursesUseCase } from './application/use-cases/search-category-courses.use-case';
import { SearchCoursesUseCase } from './application/use-cases/search-courses.use-case';
import { UpdateCategoryUseCase } from './application/use-cases/update-category.use-case';
import { CourseSearchIndexRepository } from './domain/repositories/course-search-index.repository';
import { CourseSearchIndexHandler } from './infrastructure/events/course-search-index.handler';
import { PrismaCourseIndexSourceReader } from './infrastructure/persistence/prisma-course-index-source.reader';
import { PrismaCourseSearchIndexRepository } from './infrastructure/persistence/prisma-course-search-index.repository';
import { SearchController } from './presentation/controllers/search.controller';

@Module({
  imports: [PrismaModule, EventsModule],
  controllers: [SearchController],
  providers: [
    SearchCoursesUseCase,
    SearchCategoryCoursesUseCase,
    IndexCourseUseCase,
    GetCategoriesUseCase,
    CreateCategoryUseCase,
    UpdateCategoryUseCase,
    DeleteCategoryUseCase,
    CourseSearchIndexHandler,
    {
      provide: CourseSearchIndexRepository,
      useClass: PrismaCourseSearchIndexRepository,
    },
    {
      provide: CourseIndexSourcePort,
      useClass: PrismaCourseIndexSourceReader,
    },
  ],
  exports: [
    SearchCoursesUseCase,
    SearchCategoryCoursesUseCase,
    GetCategoriesUseCase,
    CreateCategoryUseCase,
    UpdateCategoryUseCase,
    DeleteCategoryUseCase,
    CourseSearchIndexRepository,
  ],
})
export class SearchModule {}
