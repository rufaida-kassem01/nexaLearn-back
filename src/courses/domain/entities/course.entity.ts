import {
  CourseImmutableException,
  DuplicateModuleOrderException,
  ModuleNotFoundException,
} from '../exceptions/course.exceptions';
import {
  CoursePublishedEvent,
  LessonAddedEvent,
  ModuleAddedEvent,
} from '../events/course.events';
import { DomainEvent } from '../events/domain-event';
import { LessonContentType, LessonEntity } from './lesson.entity';
import { ModuleEntity } from './module.entity';

export enum CourseLevel {
  BEGINNER = 'BEGINNER',
  INTERMEDIATE = 'INTERMEDIATE',
  ADVANCED = 'ADVANCED',
  ALL_LEVELS = 'ALL_LEVELS',
}

export enum CourseStatus {
  DRAFT = 'DRAFT',
  UNDER_REVIEW = 'UNDER_REVIEW',
  PUBLISHED = 'PUBLISHED',
  ARCHIVED = 'ARCHIVED',
}

export interface CourseProps {
  id: bigint;
  instructorId: bigint;
  categoryId: bigint | null;
  title: string;
  subtitle: string | null;
  description: string | null;
  language: string;
  level: CourseLevel;
  thumbnailUrl: string | null;
  previewVideoUrl: string | null;
  status: CourseStatus;
  isFree: boolean;
  basePrice: number;
  ratingAvg: number;
  totalEnrollments: number;
  isDeleted: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  modules?: ModuleEntity[];
  loadedScopes?: string[];
}

export class CourseEntity {
  readonly id: bigint;
  readonly instructorId: bigint;
  readonly categoryId: bigint | null;
  readonly title: string;
  readonly subtitle: string | null;
  readonly description: string | null;
  readonly language: string;
  readonly level: CourseLevel;
  readonly thumbnailUrl: string | null;
  readonly previewVideoUrl: string | null;
  status: CourseStatus;
  readonly isFree: boolean;
  readonly basePrice: number;
  readonly ratingAvg: number;
  readonly totalEnrollments: number;
  readonly isDeleted: boolean;
  version: number;
  readonly createdAt: Date;
  updatedAt: Date;
  private readonly modules: ModuleEntity[];
  private readonly domainEvents: DomainEvent[];
  private readonly loadedScopes: Set<string>;

  constructor(props: CourseProps) {
    this.id = props.id;
    this.instructorId = props.instructorId;
    this.categoryId = props.categoryId;
    this.title = props.title;
    this.subtitle = props.subtitle;
    this.description = props.description;
    this.language = props.language;
    this.level = props.level;
    this.thumbnailUrl = props.thumbnailUrl;
    this.previewVideoUrl = props.previewVideoUrl;
    this.status = props.status;
    this.isFree = props.isFree;
    this.basePrice = props.basePrice;
    this.ratingAvg = props.ratingAvg;
    this.totalEnrollments = props.totalEnrollments;
    this.isDeleted = props.isDeleted;
    this.version = props.version;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
    this.modules = props.modules ?? [];
    this.domainEvents = [];
    this.loadedScopes = new Set(props.loadedScopes ?? []);
  }

  isPublished(): boolean {
    return this.status === CourseStatus.PUBLISHED;
  }

  isDraft(): boolean {
    return this.status === CourseStatus.DRAFT;
  }

  isPaidCourse(): boolean {
    return !this.isFree && this.basePrice > 0;
  }

  getModules(): ModuleEntity[] {
    return [...this.modules]
      .filter((module) => !module.isDeleted)
      .sort((a, b) => a.orderIndex - b.orderIndex);
  }

  addModule(input: {
    title: string;
    description?: string | null;
    orderIndex: number;
    isPublished?: boolean;
  }): ModuleEntity {
    this.assertMutable();
    this.assertScopeLoaded('modules');
    const duplicate = this.modules.some(
      (m) => !m.isDeleted && m.orderIndex === input.orderIndex,
    );
    if (duplicate) {
      throw new DuplicateModuleOrderException(this.id, input.orderIndex);
    }

    const module = new ModuleEntity({
      id: null,
      courseId: this.id,
      title: input.title,
      description: input.description ?? null,
      orderIndex: input.orderIndex,
      isPublished: input.isPublished ?? false,
      isDeleted: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      lessons: [],
    });
    this.modules.push(module);
    this.updatedAt = new Date();
    this.addDomainEvent(
      new ModuleAddedEvent(this.id.toString(), input.orderIndex, input.title),
    );
    return module;
  }

  addLesson(
    moduleId: bigint,
    input: {
      title: string;
      contentType?: LessonContentType;
      contentUrl?: string | null;
      durationSecs?: number | null;
      orderIndex: number;
      isPreview?: boolean;
      isPublished?: boolean;
      transcript?: string | null;
    },
  ): LessonEntity {
    this.assertMutable();
    this.assertScopeLoaded('modules');
    this.assertScopeLoaded('lessons');
    const module = this.modules.find((m) => m.id === moduleId);
    if (!module) {
      throw new ModuleNotFoundException(moduleId);
    }
    const lesson = module.addLesson(input);
    this.updatedAt = new Date();
    this.addDomainEvent(
      new LessonAddedEvent(
        this.id.toString(),
        moduleId.toString(),
        input.orderIndex,
        input.title,
      ),
    );
    return lesson;
  }

  reorderModules(moduleIdsInOrder: string[]): void {
    this.assertMutable();
    this.assertScopeLoaded('modules');
    const unique = new Set(moduleIdsInOrder);
    if (unique.size !== moduleIdsInOrder.length) {
      throw new Error('Module reorder payload contains duplicate ids.');
    }
    const activeModules = this.getModules();
    if (moduleIdsInOrder.length !== activeModules.length) {
      throw new Error('Module reorder payload must include all module ids.');
    }

    const indexed = new Map(activeModules.map((m) => [m.id?.toString(), m]));
    const reordered: ModuleEntity[] = [];
    for (const id of moduleIdsInOrder) {
      const module = indexed.get(id);
      if (!module) {
        throw new Error(`Module ${id} does not belong to course ${this.id}.`);
      }
      reordered.push(module);
    }

    reordered.forEach((module, idx) => {
      module.orderIndex = idx + 1;
    });
    const deleted = this.modules.filter((m) => m.isDeleted);
    this.modules.splice(0, this.modules.length, ...reordered, ...deleted);
    this.updatedAt = new Date();
  }

  reorderLessons(moduleId: bigint, lessonIdsInOrder: string[]): void {
    this.assertMutable();
    this.assertScopeLoaded('modules');
    this.assertScopeLoaded('lessons');
    const module = this.modules.find((m) => m.id === moduleId);
    if (!module) {
      throw new ModuleNotFoundException(moduleId);
    }
    module.reorderLessons(lessonIdsInOrder);
    this.updatedAt = new Date();
  }

  submitForReview(): void {
    if (this.status !== CourseStatus.DRAFT) {
      throw new Error('Only draft courses can be submitted for review.');
    }
    this.status = CourseStatus.UNDER_REVIEW;
    this.updatedAt = new Date();
  }

  publish(): void {
    this.assertScopeLoaded('modules');
    this.assertScopeLoaded('lessons');
    if (this.getModules().length === 0) {
      throw new Error('Course must contain at least one module to publish.');
    }
    const hasLessons = this.getModules().some((m) => m.getLessons().length > 0);
    if (!hasLessons) {
      throw new Error('Course must contain at least one lesson to publish.');
    }
    if (
      this.status !== CourseStatus.DRAFT &&
      this.status !== CourseStatus.UNDER_REVIEW
    ) {
      throw new Error('Only draft/review courses can be published.');
    }
    this.status = CourseStatus.PUBLISHED;
    this.updatedAt = new Date();
    this.addDomainEvent(new CoursePublishedEvent(this.id.toString()));
  }

  private assertMutable(): void {
    if (this.status === CourseStatus.PUBLISHED || this.status === CourseStatus.ARCHIVED) {
      throw new CourseImmutableException(this.id);
    }
  }

  removeModule(moduleId: bigint, now: Date = new Date()): void {
    this.assertMutable();
    this.assertScopeLoaded('modules');
    const module = this.modules.find((m) => m.id === moduleId && !m.isDeleted);
    if (!module) {
      throw new ModuleNotFoundException(moduleId);
    }
    module.softDelete(now);
    this.updatedAt = now;
  }

  removeLesson(
    moduleId: bigint,
    lessonId: bigint,
    now: Date = new Date(),
  ): void {
    this.assertMutable();
    this.assertScopeLoaded('modules');
    this.assertScopeLoaded('lessons');
    const module = this.modules.find((m) => m.id === moduleId && !m.isDeleted);
    if (!module) {
      throw new ModuleNotFoundException(moduleId);
    }
    module.removeLesson(lessonId, now);
    this.updatedAt = now;
  }

  private addDomainEvent(event: DomainEvent): void {
    this.domainEvents.push(event);
  }

  pullDomainEvents(): DomainEvent[] {
    const events = [...this.domainEvents];
    this.domainEvents.length = 0;
    return events;
  }

  hasScope(scope: string): boolean {
    return this.loadedScopes.has(scope);
  }

  private assertScopeLoaded(scope: string): void {
    if (!this.loadedScopes.has(scope)) {
      throw new Error(`Required aggregate scope "${scope}" is not loaded.`);
    }
  }
}
