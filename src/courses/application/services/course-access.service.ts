import { Injectable } from '@nestjs/common';
import { CourseEntity } from '../../domain/entities/course.entity';
import { LessonEntity } from '../../domain/entities/lesson.entity';
import type { CourseAccessContext } from './access-context.types';

@Injectable()
export class CourseAccessService {
  /**
   * Lesson-level gate. `context` may be null for anonymous viewers (all flags false).
   */
  canAccessLesson(input: {
    context: CourseAccessContext | null;
    course: CourseEntity;
    lesson: LessonEntity;
  }): boolean {
    const { context, course, lesson } = input;
    if (context?.isAdmin) {
      return true;
    }
    if (context?.isInstructorForCourse) {
      return true;
    }
    if (!course.isPublished()) {
      return false;
    }
    if (lesson.isPreview) {
      return true;
    }
    if (!lesson.isPublished) {
      return false;
    }
    if (context?.enrollmentIsActive) {
      return true;
    }
    return false;
  }

  canAccessCourseContent(input: {
    context: CourseAccessContext | null;
    course: CourseEntity;
  }): boolean {
    const { context, course } = input;
    if (context?.isAdmin) {
      return true;
    }
    if (context?.isInstructorForCourse) {
      return true;
    }
    return course.isPublished();
  }

  isStaffViewer(context: CourseAccessContext | null, course: CourseEntity): boolean {
    if (context?.isAdmin) {
      return true;
    }
    if (context?.isInstructorForCourse) {
      return true;
    }
    return false;
  }
}
