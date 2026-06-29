import { Inject, Injectable } from '@nestjs/common';
import {
  CourseDetailsResponseDto,
  ListCoursesResponseDto,
} from '../dtos/course-response.dto';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { LessonEntity } from '../../domain/entities/lesson.entity';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';

@Injectable()
export class ListCoursesUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: CourseRepository,
  ) {}

  async execute(input: {
    limit: number;
    cursor?: bigint | null;
  }): Promise<ListCoursesResponseDto> {
    const take = input.limit + 1;
    const courses = await this.courseRepository.findPageWithStructure({
      limit: take,
      cursor: input.cursor ?? null,
    });
    const hasMore = courses.length > input.limit;
    const pageCourses = hasMore ? courses.slice(0, input.limit) : courses;

    const items = pageCourses.map((course) => {
      const lessonsByModuleId = new Map<string, LessonEntity[]>();
      const modules = course.getModules();
      for (const module of modules) {
        if (module.id == null) continue;
        lessonsByModuleId.set(module.id.toString(), module.getLessons());
      }
      return CourseDetailsResponseDto.fromEntities(
        course,
        modules,
        lessonsByModuleId,
      );
    });

    const lastItem = items[items.length - 1];
    return new ListCoursesResponseDto({
      items,
      nextCursor: hasMore && lastItem ? lastItem.id : null,
      hasMore,
    });
  }
}
