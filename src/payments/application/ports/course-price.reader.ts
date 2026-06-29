export abstract class CoursePriceReader {
  abstract getPrice(courseId: bigint): Promise<{ amount: number; currency: string; isFree: boolean } | null>;
}

export const COURSE_PRICE_READER = Symbol('COURSE_PRICE_READER');

