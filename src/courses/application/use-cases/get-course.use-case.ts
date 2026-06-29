import { Inject, Injectable } from '@nestjs/common';
import { CourseDetailsResponseDto } from '../dtos/course-response.dto';
import { CourseNotFoundException } from '../../domain/exceptions/course.exceptions';
import { LessonEntity } from '../../domain/entities/lesson.entity';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';

@Injectable()
export class GetCourseUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: CourseRepository,
  ) {}

  async execute(courseId: bigint): Promise<CourseDetailsResponseDto> {
    const course = await this.courseRepository.findByIdWithStructure(courseId);
    if (!course || course.isDeleted) {
      throw new CourseNotFoundException(courseId);
    }
    const lessonsByModuleId = new Map<string, LessonEntity[]>();
    for (const module of course.getModules()) {
      if (module.id == null) continue;
      lessonsByModuleId.set(module.id.toString(), module.getLessons());
    }

    return CourseDetailsResponseDto.fromEntities(
      course,
      course.getModules(),
      lessonsByModuleId,
    );
  }
}
