import { Prisma } from '@prisma/client';

export type CourseSearchIndexReadModel = {
  courseId: bigint;
  title: string;
  description: string | null;
  instructorId: bigint;
  instructorName: string | null;
  categoryId: bigint | null;
  categoryName: string | null;
  language: string;
  level: string;
  priceInCents: number;
  enrollmentCount: number;
  ratingAvg: Prisma.Decimal | null;
  thumbnailUrl: string | null;
  status: string;
  isDeleted: boolean;
  isActive: boolean;
  publishedAt: Date | null;
  updatedAt: Date;
};
