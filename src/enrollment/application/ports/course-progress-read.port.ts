export abstract class CourseProgressReadPort {
  abstract getCompletedLessonCount(userId: string, courseId: bigint): Promise<number>;
}

export const COURSE_PROGRESS_READ = Symbol('COURSE_PROGRESS_READ');
