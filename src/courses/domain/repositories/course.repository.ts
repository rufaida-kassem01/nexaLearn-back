import { Prisma } from '@prisma/client';
import { CourseEntity } from '../entities/course.entity';
import { LessonEntity } from '../entities/lesson.entity';

export interface CreateCourseData {
  instructorId: bigint;
  categoryId?: bigint | null;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  language?: string;
  level?: string;
  thumbnailUrl?: string | null;
  previewVideoUrl?: string | null;
  isFree?: boolean;
  basePrice?: number;
}

export interface ListCoursesPageQuery {
  limit: number;
  cursor?: bigint | null;
}

export abstract class CourseRepository {
  abstract runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;
  abstract create(data: CreateCourseData): Promise<CourseEntity>;
  abstract findById(
    id: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity | null>;
  abstract findByIdWithStructure(
    id: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity | null>;
  abstract findByIdForModuleUpdate(
    id: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity | null>;
  abstract findByIdForLessonUpdate(
    courseId: bigint,
    moduleId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity | null>;
  abstract findMany(): Promise<CourseEntity[]>;
  abstract findManyWithStructure(
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity[]>;
  abstract findPageWithStructure(
    query: ListCoursesPageQuery,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity[]>;
  abstract save(
    course: CourseEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity>;
  abstract exists(id: bigint): Promise<boolean>;

  /** Single round-trip for lesson access checks (course row + lesson row). */
  abstract findLessonWithCourseByLessonId(
    lessonId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<{ course: CourseEntity; lesson: LessonEntity } | null>;
}
