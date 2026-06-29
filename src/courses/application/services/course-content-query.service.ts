import { Injectable } from '@nestjs/common';
import { CourseEntity } from '../../domain/entities/course.entity';
import { CourseAccessService } from './course-access.service';
import type { CourseAccessContext } from './access-context.types';

export type CourseContentLessonView = {
  title: string;
  locked: boolean;
  isPreview: boolean;
};

export type CourseContentModuleView = {
  title: string;
  lessons: CourseContentLessonView[];
};

export type CourseContentForUserResult = {
  modules: CourseContentModuleView[];
};

/**
 * Read-side projection for catalog + lock flags (CQRS-lite over the aggregate read model).
 */
@Injectable()
export class CourseContentQueryService {
  constructor(private readonly access: CourseAccessService) {}

  projectForUser(
    course: CourseEntity,
    context: CourseAccessContext | null,
  ): CourseContentForUserResult {
    const staff = this.access.isStaffViewer(context, course);
    const modulesOut: CourseContentModuleView[] = [];

    for (const mod of course.getModules()) {
      if (!staff && !mod.isPublished) {
        continue;
      }
      const lessonsOut: CourseContentLessonView[] = [];
      for (const lesson of mod.getLessons()) {
        if (!staff && !lesson.isPublished && !lesson.isPreview) {
          continue;
        }
        const locked = !this.access.canAccessLesson({
          context,
          course,
          lesson,
        });
        lessonsOut.push({
          title: lesson.title,
          locked,
          isPreview: lesson.isPreview,
        });
      }
      if (lessonsOut.length === 0 && !staff) {
        continue;
      }
      modulesOut.push({ title: mod.title, lessons: lessonsOut });
    }

    return { modules: modulesOut };
  }
}
