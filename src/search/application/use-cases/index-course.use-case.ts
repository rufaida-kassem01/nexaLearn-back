import { Inject, Injectable } from '@nestjs/common';
import { CourseIndexSourcePort } from '../ports/course-index-source.port';
import { CourseSearchIndexRepository } from '../../domain/repositories/course-search-index.repository';

@Injectable()
export class IndexCourseUseCase {
  constructor(
    private readonly courseIndexSource: CourseIndexSourcePort,
    @Inject(CourseSearchIndexRepository)
    private readonly searchIndex: CourseSearchIndexRepository,
  ) {}

  async execute(
    courseId: bigint,
    projection?: { eventId: string; handlerName: string },
  ): Promise<void> {
    const course = await this.courseIndexSource.findPublishedCourseForIndex(courseId);
    if (!course) return;

    const [instructorName, categoryName] = await Promise.all([
      this.searchIndex.findInstructorName(course.instructorId),
      this.searchIndex.findCategoryName(course.categoryId),
    ]);

    await this.searchIndex.runInTransaction(async (tx) => {
      if (projection) {
        const ok = await this.searchIndex.tryBeginProjectionEvent(
          tx,
          projection.eventId,
          projection.handlerName,
        );
        if (!ok) return;
      }

      await this.searchIndex.upsertCourse(
        {
          ...course,
          instructorName,
          categoryName,
          isActive:
            course.status === 'PUBLISHED' && course.isDeleted === false,
        },
        tx,
      );
    });
  }
}
