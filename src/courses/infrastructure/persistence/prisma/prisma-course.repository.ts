import { Injectable } from '@nestjs/common';
import {
  Course as PrismaCourse,
  Module as PrismaModuleRecord,
  Prisma,
} from '@prisma/client';
import { OutboxPublisher } from '../../../../common/events/outbox.publisher';
import { PrismaService } from '../../../../prisma/prisma.service';
import {
  CourseEntity,
  CourseLevel,
  CourseStatus,
} from '../../../domain/entities/course.entity';
import {
  CourseRepository,
  CreateCourseData,
  ListCoursesPageQuery,
} from '../../../domain/repositories/course.repository';
import {
  LessonContentType,
  LessonEntity,
} from '../../../domain/entities/lesson.entity';
import { ModuleEntity } from '../../../domain/entities/module.entity';
import {
  CourseOptimisticLockException,
  ModuleNotFoundException,
} from '../../../domain/exceptions/course.exceptions';

@Injectable()
export class PrismaCourseRepository implements CourseRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outboxPublisher: OutboxPublisher,
  ) {}

  async runInTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction((tx) => work(tx));
  }

  async create(data: CreateCourseData): Promise<CourseEntity> {
    const record = await this.prisma.course.create({
      data: {
        instructorId: data.instructorId,
        categoryId: data.categoryId ?? null,
        title: data.title,
        subtitle: data.subtitle ?? null,
        description: data.description ?? null,
        language: data.language ?? 'en',
        level: (data.level as any) ?? 'ALL_LEVELS',
        thumbnailUrl: data.thumbnailUrl ?? null,
        previewVideoUrl: data.previewVideoUrl ?? null,
        status: 'DRAFT',
        isFree: data.isFree ?? false,
        basePrice: data.basePrice ?? 0,
        ratingAvg: 0,
        totalEnrollments: 0,
        isDeleted: false,
        version: 0,
      },
    });
    return this.toEntity(record, [], ['modules']);
  }

  async findById(
    id: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity | null> {
    const db = tx ?? this.prisma;
    const record = await db.course.findUnique({ where: { id } });
    return record ? this.toEntity(record, [], []) : null;
  }

  async findByIdWithStructure(
    id: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity | null> {
    const db = tx ?? this.prisma;
    const record = await db.course.findFirst({
      where: { id, isDeleted: false },
      include: {
        modules: {
          where: { isDeleted: false },
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              where: { isDeleted: false },
              orderBy: { orderIndex: 'asc' },
            },
          },
        },
      },
    });
    if (!record) return null;
    return this.toEntity(record, record.modules, ['modules', 'lessons']);
  }

  async findByIdForModuleUpdate(
    id: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity | null> {
    const db = tx ?? this.prisma;
    const record = await db.course.findFirst({
      where: { id, isDeleted: false },
      include: {
        modules: {
          where: { isDeleted: false },
          orderBy: { orderIndex: 'asc' },
        },
      },
    });
    if (!record) return null;
    return this.toEntity(record, record.modules, ['modules']);
  }

  async findByIdForLessonUpdate(
    courseId: bigint,
    moduleId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity | null> {
    const db = tx ?? this.prisma;
    const record = await db.course.findFirst({
      where: { id: courseId, isDeleted: false },
      include: {
        modules: {
          where: { id: moduleId, isDeleted: false },
          include: {
            lessons: {
              where: { isDeleted: false },
              orderBy: { orderIndex: 'asc' },
            },
          },
        },
      },
    });
    if (!record) return null;
    if (record.modules.length === 0) {
      throw new ModuleNotFoundException(moduleId);
    }
    return this.toEntity(record, record.modules, ['modules', 'lessons']);
  }

  async findMany(): Promise<CourseEntity[]> {
    const records = await this.prisma.course.findMany({
      where: { isDeleted: false },
      orderBy: { createdAt: 'desc' },
    });
    return records.map((record) => this.toEntity(record, [], []));
  }

  async findManyWithStructure(
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity[]> {
    const db = tx ?? this.prisma;
    const records = await db.course.findMany({
      where: { isDeleted: false },
      include: {
        modules: {
          where: { isDeleted: false },
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              where: { isDeleted: false },
              orderBy: { orderIndex: 'asc' },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return records.map((record) =>
      this.toEntity(record, record.modules, ['modules', 'lessons']),
    );
  }

  async findPageWithStructure(
    query: ListCoursesPageQuery,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity[]> {
    const db = tx ?? this.prisma;
    const records = await db.course.findMany({
      where: {
        isDeleted: false,
        ...(query.cursor != null ? { id: { lt: query.cursor } } : {}),
      },
      include: {
        modules: {
          where: { isDeleted: false },
          orderBy: { orderIndex: 'asc' },
          include: {
            lessons: {
              where: { isDeleted: false },
              orderBy: { orderIndex: 'asc' },
            },
          },
        },
      },
      orderBy: { id: 'desc' },
      take: query.limit,
    });
    return records.map((record) =>
      this.toEntity(record, record.modules, ['modules', 'lessons']),
    );
  }

  async save(
    course: CourseEntity,
    tx?: Prisma.TransactionClient,
  ): Promise<CourseEntity> {
    const db = tx ?? this.prisma;
    const domainEvents = course.pullDomainEvents();
    const updateResult = await db.course.updateMany({
      where: { id: course.id, version: course.version },
      data: {
        title: course.title,
        subtitle: course.subtitle,
        description: course.description,
        language: course.language,
        level: course.level as any,
        thumbnailUrl: course.thumbnailUrl,
        previewVideoUrl: course.previewVideoUrl,
        status: course.status as any,
        isFree: course.isFree,
        basePrice: course.basePrice,
        isDeleted: course.isDeleted,
        version: { increment: 1 },
        updatedAt: course.updatedAt,
      },
    });
    if (updateResult.count === 0) {
      throw new CourseOptimisticLockException(course.id);
    }
    course.version += 1;

    const persisted = await db.course.findUnique({
      where: { id: course.id },
      include: {
        modules: {
          where: { isDeleted: false },
          include: {
            lessons: {
              where: { isDeleted: false },
            },
          },
        },
      },
    });
    if (!persisted) {
      throw new Error(`Course ${course.id.toString()} was not found for save.`);
    }
    const persistedModules = new Map(
      persisted.modules.map((module) => [module.id.toString(), module]),
    );

    const aggregateModules = course.getModules();
    const aggregateModuleIds = new Set(
      aggregateModules
        .filter((module) => module.id != null)
        .map((module) => module.id!.toString()),
    );

    for (const persistedModule of persisted.modules) {
      if (!aggregateModuleIds.has(persistedModule.id.toString())) {
        await db.lesson.updateMany({
          where: { moduleId: persistedModule.id, isDeleted: false },
          data: { isDeleted: true },
        });
        await db.module.update({
          where: { id: persistedModule.id },
          data: { isDeleted: true },
        });
      }
    }

    for (const module of aggregateModules) {
      let moduleId = module.id;
      if (moduleId == null) {
        const created = await db.module.create({
          data: {
            courseId: course.id,
            title: module.title,
            description: module.description,
            orderIndex: module.orderIndex,
            isPublished: module.isPublished,
            isDeleted: module.isDeleted,
          },
        });
        moduleId = created.id;
        module.id = created.id;
      } else {
        const existing = persistedModules.get(moduleId.toString());
        if (!existing) {
          throw new Error(`Module ${moduleId.toString()} not found for save.`);
        }
        await db.module.update({
          where: { id: moduleId },
          data: {
            title: module.title,
            description: module.description,
            orderIndex: module.orderIndex,
            isPublished: module.isPublished,
            isDeleted: module.isDeleted,
            updatedAt: module.updatedAt,
          },
        });
      }

      if (course.hasScope('lessons')) {
        const existingLessons = new Map(
          (persistedModules.get(moduleId.toString())?.lessons ?? []).map(
            (lesson) => [lesson.id.toString(), lesson],
          ),
        );
        const aggregateLessons = module.getLessons();
        const aggregateLessonIds = new Set(
          aggregateLessons
            .filter((lesson) => lesson.id != null)
            .map((lesson) => lesson.id!.toString()),
        );

        for (const persistedLesson of existingLessons.values()) {
          if (!aggregateLessonIds.has(persistedLesson.id.toString())) {
            await db.lesson.update({
              where: { id: persistedLesson.id },
              data: { isDeleted: true },
            });
          }
        }

        for (const lesson of aggregateLessons) {
          if (lesson.id == null) {
            const createdLesson = await db.lesson.create({
              data: {
                moduleId,
                title: lesson.title,
                contentType: lesson.contentType as any,
                contentUrl: lesson.contentUrl,
                durationSecs: lesson.durationSecs,
                orderIndex: lesson.orderIndex,
                isPreview: lesson.isPreview,
                isPublished: lesson.isPublished,
                isDeleted: lesson.isDeleted,
                transcript: lesson.transcript,
              },
            });
            lesson.id = createdLesson.id;
            continue;
          }

          await db.lesson.update({
            where: { id: lesson.id },
            data: {
              title: lesson.title,
              contentType: lesson.contentType as any,
              contentUrl: lesson.contentUrl,
              durationSecs: lesson.durationSecs,
              orderIndex: lesson.orderIndex,
              isPreview: lesson.isPreview,
              isPublished: lesson.isPublished,
              isDeleted: lesson.isDeleted,
              transcript: lesson.transcript,
              updatedAt: lesson.updatedAt,
            },
          });
        }
      }
    }

    const reloaded = await this.findByIdWithStructure(course.id, tx);
    if (!reloaded) {
      throw new Error(`Course ${course.id.toString()} disappeared after save.`);
    }
    if (domainEvents.length) {
      await this.outboxPublisher.publishMany(domainEvents as any, db);
    }
    return reloaded;
  }

  async exists(id: bigint): Promise<boolean> {
    const count = await this.prisma.course.count({
      where: { id, isDeleted: false },
    });
    return count > 0;
  }

  async findLessonWithCourseByLessonId(
    lessonId: bigint,
    tx?: Prisma.TransactionClient,
  ): Promise<{ course: CourseEntity; lesson: LessonEntity } | null> {
    const db = tx ?? this.prisma;
    const row = await db.lesson.findFirst({
      where: { id: lessonId, isDeleted: false },
      include: {
        module: {
          include: { course: true },
        },
      },
    });
    if (!row?.module?.course) {
      return null;
    }
    if (row.module.isDeleted || row.module.course.isDeleted) {
      return null;
    }
    const courseRecord = row.module.course;
    const course = this.toEntity(courseRecord, [], []);
    const lesson = new LessonEntity({
      id: row.id,
      moduleId: row.moduleId,
      title: row.title,
      contentType: row.contentType as unknown as LessonContentType,
      contentUrl: row.contentUrl ?? null,
      durationSecs: row.durationSecs ?? null,
      orderIndex: row.orderIndex,
      isPreview: row.isPreview,
      isPublished: row.isPublished,
      isDeleted: row.isDeleted,
      transcript: row.transcript ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
    return { course, lesson };
  }

  private toEntity(
    record: PrismaCourse,
    modules: Array<
      | Prisma.ModuleGetPayload<{
          include: { lessons: true };
        }>
      | PrismaModuleRecord
    >,
    loadedScopes: string[],
  ): CourseEntity {
    return new CourseEntity({
      id: record.id,
      instructorId: record.instructorId,
      categoryId: record.categoryId ?? null,
      title: record.title,
      subtitle: record.subtitle ?? null,
      description: record.description ?? null,
      language: record.language,
      level: record.level as unknown as CourseLevel,
      thumbnailUrl: record.thumbnailUrl ?? null,
      previewVideoUrl: record.previewVideoUrl ?? null,
      status: record.status as unknown as CourseStatus,
      isFree: record.isFree,
      basePrice: Number(record.basePrice),
      ratingAvg: Number(record.ratingAvg),
      totalEnrollments: record.totalEnrollments,
      isDeleted: record.isDeleted,
      version: record.version,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      loadedScopes,
      modules: modules.map(
        (module) =>
          new ModuleEntity({
            id: module.id,
            courseId: module.courseId,
            title: module.title,
            description: module.description ?? null,
            orderIndex: module.orderIndex,
            isPublished: module.isPublished,
            isDeleted: module.isDeleted,
            createdAt: module.createdAt,
            updatedAt: module.updatedAt,
            lessons:
              'lessons' in module
                ? module.lessons.map(
                    (lesson) =>
                      new LessonEntity({
                        id: lesson.id,
                        moduleId: lesson.moduleId,
                        title: lesson.title,
                        contentType:
                          lesson.contentType as unknown as LessonContentType,
                        contentUrl: lesson.contentUrl ?? null,
                        durationSecs: lesson.durationSecs ?? null,
                        orderIndex: lesson.orderIndex,
                        isPreview: lesson.isPreview,
                        isPublished: lesson.isPublished,
                        isDeleted: lesson.isDeleted,
                        transcript: lesson.transcript ?? null,
                        createdAt: lesson.createdAt,
                        updatedAt: lesson.updatedAt,
                      }),
                  )
                : [],
          }),
      ),
    });
  }
}
