export class CourseNotFoundException extends Error {
  constructor(courseId: bigint) {
    super(`Course with id ${courseId} was not found.`);
    this.name = 'CourseNotFoundException';
  }
}

export class ModuleNotFoundException extends Error {
  constructor(moduleId: bigint) {
    super(`Module with id ${moduleId} was not found.`);
    this.name = 'ModuleNotFoundException';
  }
}

export class LessonNotFoundException extends Error {
  constructor(lessonId: bigint) {
    super(`Lesson with id ${lessonId} was not found.`);
    this.name = 'LessonNotFoundException';
  }
}

export class DuplicateModuleOrderException extends Error {
  constructor(courseId: bigint, orderIndex: number) {
    super(
      `A module with orderIndex ${orderIndex} already exists in course ${courseId}.`,
    );
    this.name = 'DuplicateModuleOrderException';
  }
}

export class DuplicateLessonOrderException extends Error {
  constructor(moduleId: bigint, orderIndex: number) {
    super(
      `A lesson with orderIndex ${orderIndex} already exists in module ${moduleId}.`,
    );
    this.name = 'DuplicateLessonOrderException';
  }
}

export class ModuleNotInCourseException extends Error {
  constructor(moduleId: bigint, courseId: bigint) {
    super(`Module ${moduleId} does not belong to course ${courseId}.`);
    this.name = 'ModuleNotInCourseException';
  }
}

export class CourseImmutableException extends Error {
  constructor(courseId: bigint) {
    super(`Course ${courseId} is immutable in its current state.`);
    this.name = 'CourseImmutableException';
  }
}

export class CourseOptimisticLockException extends Error {
  constructor(courseId: bigint) {
    super(
      `Course ${courseId} was modified by another request. Please retry the operation.`,
    );
    this.name = 'CourseOptimisticLockException';
  }
}

export class InstructorNotFoundException extends Error {
  constructor(instructorId: bigint) {
    super(`Instructor with id ${instructorId} was not found.`);
    this.name = 'InstructorNotFoundException';
  }
}

export class CategoryNotFoundException extends Error {
  constructor(categoryId: bigint) {
    super(`Category with id ${categoryId} was not found.`);
    this.name = 'CategoryNotFoundException';
  }
}
