import { Inject, Injectable } from '@nestjs/common';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';
import { CourseNotFoundException } from '../../domain/exceptions/course.exceptions';
import { CourseDetailsResponseDto } from '../dtos/course-response.dto';
import { LessonEntity } from '../../domain/entities/lesson.entity';
import { withOptimisticRetry } from '../utils/with-optimistic-retry';

@Injectable()
export class PublishCourseUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: CourseRepository,
  ) {}

  async execute(courseId: bigint): Promise<CourseDetailsResponseDto> {
    return withOptimisticRetry(() =>
      this.courseRepository.runInTransaction(async (tx) => {
      const course = await this.courseRepository.findByIdWithStructure(courseId, tx);
      if (!course) {
        throw new CourseNotFoundException(courseId);
      }

      course.publish();
      const saved = await this.courseRepository.save(course, tx);
      const lessonsByModuleId = new Map<string, LessonEntity[]>();
      for (const module of saved.getModules()) {
        if (module.id == null) continue;
        lessonsByModuleId.set(module.id.toString(), module.getLessons());
      }
      return CourseDetailsResponseDto.fromEntities(
        saved,
        saved.getModules(),
        lessonsByModuleId,
      );
      }),
    );
  }
}
