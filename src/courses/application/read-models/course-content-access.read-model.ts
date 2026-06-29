/**
 * CQRS-lite read model aliases for course catalog + access projection.
 * Source of truth for shape lives on {@link CourseContentQueryService}.
 */
export type {
  CourseContentForUserResult as CourseContentAccessReadModel,
  CourseContentLessonView as CourseContentLessonReadModel,
  CourseContentModuleView as CourseContentModuleReadModel,
} from '../services/course-content-query.service';
