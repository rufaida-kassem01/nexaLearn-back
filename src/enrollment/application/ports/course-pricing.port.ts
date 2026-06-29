export abstract class CoursePricingReader {
  abstract isFreeCourse(courseId: bigint): Promise<boolean>;
}

export const COURSE_PRICING_READER = Symbol('COURSE_PRICING_READER');
