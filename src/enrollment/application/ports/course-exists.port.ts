export abstract class CourseExistsReader {
  abstract existsById(courseId: bigint): Promise<boolean>;
}

export const COURSE_EXISTS_READER = Symbol('COURSE_EXISTS_READER');
