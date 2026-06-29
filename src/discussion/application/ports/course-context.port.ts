/**
 * Read-only access to Course-context facts the Discussion context needs, exposed
 * as a port so Discussion never depends on Courses internals. Resolved by value
 * (ids), mirroring how other contexts reference course/instructor ids.
 */
export interface LessonContext {
  courseId: bigint;
  lessonTitle: string;
}

export abstract class CourseContextPort {
  /** Resolve a lesson's owning course and title, or null if the lesson is gone. */
  abstract getLessonContext(lessonId: bigint): Promise<LessonContext | null>;

  /** The instructor (user) id that owns a course, or null if unknown. */
  abstract getInstructorUserId(courseId: bigint): Promise<string | null>;

  /** True when the user is the instructor that owns the course. */
  abstract isCourseInstructor(courseId: bigint, userId: string): Promise<boolean>;
}
