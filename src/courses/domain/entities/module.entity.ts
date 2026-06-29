import { DuplicateLessonOrderException } from '../exceptions/course.exceptions';
import { LessonContentType, LessonEntity } from './lesson.entity';

export interface ModuleProps {
  id: bigint | null;
  courseId: bigint;
  title: string;
  description: string | null;
  orderIndex: number;
  isPublished: boolean;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
  lessons?: LessonEntity[];
}

export class ModuleEntity {
  id: bigint | null;
  readonly courseId: bigint;
  readonly title: string;
  readonly description: string | null;
  orderIndex: number;
  isPublished: boolean;
  isDeleted: boolean;
  readonly createdAt: Date;
  updatedAt: Date;
  private readonly lessons: LessonEntity[];

  constructor(props: ModuleProps) {
    this.id = props.id;
    this.courseId = props.courseId;
    this.title = props.title;
    this.description = props.description;
    this.orderIndex = props.orderIndex;
    this.isPublished = props.isPublished;
    this.isDeleted = props.isDeleted;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
    this.lessons = props.lessons ?? [];
  }

  isVisible(): boolean {
    return this.isPublished;
  }

  getLessons(): LessonEntity[] {
    return [...this.lessons]
      .filter((lesson) => !lesson.isDeleted)
      .sort((a, b) => a.orderIndex - b.orderIndex);
  }

  addLesson(input: {
    title: string;
    contentType?: LessonContentType;
    contentUrl?: string | null;
    durationSecs?: number | null;
    orderIndex: number;
    isPreview?: boolean;
    isPublished?: boolean;
    transcript?: string | null;
  }): LessonEntity {
    const duplicate = this.lessons.some(
      (l) => !l.isDeleted && l.orderIndex === input.orderIndex,
    );
    if (duplicate) {
      throw new DuplicateLessonOrderException(this.id ?? 0n, input.orderIndex);
    }

    const lesson = new LessonEntity({
      id: null,
      moduleId: this.id ?? 0n,
      title: input.title,
      contentType: input.contentType ?? LessonContentType.VIDEO,
      contentUrl: input.contentUrl ?? null,
      durationSecs: input.durationSecs ?? null,
      orderIndex: input.orderIndex,
      isPreview: input.isPreview ?? false,
      isPublished: input.isPublished ?? false,
      isDeleted: false,
      transcript: input.transcript ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    this.lessons.push(lesson);
    this.updatedAt = new Date();
    return lesson;
  }

  reorderLessons(lessonIdsInOrder: string[]): void {
    const unique = new Set(lessonIdsInOrder);
    if (unique.size !== lessonIdsInOrder.length) {
      throw new Error('Lesson reorder payload contains duplicate ids.');
    }
    const activeLessons = this.getLessons();
    if (lessonIdsInOrder.length !== activeLessons.length) {
      throw new Error('Lesson reorder payload must include all lesson ids.');
    }

    const indexed = new Map(activeLessons.map((l) => [l.id?.toString(), l]));
    const reordered: LessonEntity[] = [];
    for (const id of lessonIdsInOrder) {
      const lesson = indexed.get(id);
      if (!lesson) {
        throw new Error(`Lesson ${id} does not belong to module ${this.id}.`);
      }
      reordered.push(lesson);
    }

    reordered.forEach((lesson, idx) => {
      lesson.orderIndex = idx + 1;
    });
    const deleted = this.lessons.filter((l) => l.isDeleted);
    this.lessons.splice(0, this.lessons.length, ...reordered, ...deleted);
    this.updatedAt = new Date();
  }

  softDelete(now: Date = new Date()): void {
    this.isDeleted = true;
    this.updatedAt = now;
    for (const lesson of this.lessons) {
      lesson.softDelete(now);
    }
  }

  removeLesson(lessonId: bigint, now: Date = new Date()): void {
    const lesson = this.lessons.find((l) => l.id === lessonId && !l.isDeleted);
    if (!lesson) {
      throw new Error(`Lesson ${lessonId.toString()} does not belong to module.`);
    }
    lesson.softDelete(now);
    this.updatedAt = now;
  }
}
