export enum LessonContentType {
  VIDEO = 'VIDEO',
  ARTICLE = 'ARTICLE',
  AUDIO = 'AUDIO',
  PDF = 'PDF',
  INTERACTIVE = 'INTERACTIVE',
  EXTERNAL_LINK = 'EXTERNAL_LINK',
}

export interface LessonProps {
  id: bigint | null;
  moduleId: bigint;
  title: string;
  contentType: LessonContentType;
  contentUrl: string | null;
  durationSecs: number | null;
  orderIndex: number;
  isPreview: boolean;
  isPublished: boolean;
  isDeleted: boolean;
  transcript: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export class LessonEntity {
  id: bigint | null;
  readonly moduleId: bigint;
  readonly title: string;
  readonly contentType: LessonContentType;
  readonly contentUrl: string | null;
  readonly durationSecs: number | null;
  orderIndex: number;
  isPreview: boolean;
  isPublished: boolean;
  isDeleted: boolean;
  readonly transcript: string | null;
  readonly createdAt: Date;
  updatedAt: Date;

  constructor(props: LessonProps) {
    this.id = props.id;
    this.moduleId = props.moduleId;
    this.title = props.title;
    this.contentType = props.contentType;
    this.contentUrl = props.contentUrl;
    this.durationSecs = props.durationSecs;
    this.orderIndex = props.orderIndex;
    this.isPreview = props.isPreview;
    this.isPublished = props.isPublished;
    this.isDeleted = props.isDeleted;
    this.transcript = props.transcript;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  isAccessibleWithoutEnrollment(): boolean {
    return this.isPreview;
  }

  hasVideo(): boolean {
    return this.contentType === LessonContentType.VIDEO;
  }

  publish(now: Date = new Date()): void {
    if (!this.contentUrl?.trim()) {
      throw new Error('Lesson must have contentUrl before publishing.');
    }
    this.isPublished = true;
    this.updatedAt = now;
  }

  softDelete(now: Date = new Date()): void {
    this.isDeleted = true;
    this.updatedAt = now;
  }
}
