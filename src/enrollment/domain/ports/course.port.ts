export abstract class CoursePort {
  abstract exists(courseId: bigint): Promise<boolean>;
  abstract isFree(courseId: bigint): Promise<boolean>;
}
