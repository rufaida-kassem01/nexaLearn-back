export type CourseIndexSourceRecord = {
  courseId: bigint;
  title: string;
  description: string | null;
  instructorId: bigint;
  categoryId: bigint | null;
  language: string;
  level: string;
  priceInCents: number;
  enrollmentCount: number;
  ratingAvg: number | null;
  thumbnailUrl: string | null;
  status: string;
  isDeleted: boolean;
  publishedAt: Date | null;
};

export abstract class CourseIndexSourcePort {
  abstract findPublishedCourseForIndex(
    courseId: bigint,
  ): Promise<CourseIndexSourceRecord | null>;
}
