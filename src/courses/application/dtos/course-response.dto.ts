import { ApiProperty } from '@nestjs/swagger';
import { CourseEntity } from '../../domain/entities/course.entity';
import { LessonEntity } from '../../domain/entities/lesson.entity';
import { ModuleEntity } from '../../domain/entities/module.entity';

export class CourseResponseDto {
  @ApiProperty({ example: '101', description: 'Course unique identifier.' })
  id: string;
  @ApiProperty({ example: '7', description: 'Instructor user identifier.' })
  instructorId: string;
  @ApiProperty({
    nullable: true,
    example: '12',
    description: 'Optional course category identifier.',
  })
  categoryId: string | null;
  @ApiProperty({ example: 'Mastering NestJS', description: 'Course title.' })
  title: string;
  @ApiProperty({
    nullable: true,
    example: 'Build scalable backend APIs',
    description: 'Optional course subtitle.',
  })
  subtitle: string | null;
  @ApiProperty({
    nullable: true,
    example: 'Production-focused NestJS course.',
    description: 'Optional full course description.',
  })
  description: string | null;
  @ApiProperty({ example: 'en', description: 'Course language code.' })
  language: string;
  @ApiProperty({ example: 'BEGINNER', description: 'Course difficulty level.' })
  level: string;
  @ApiProperty({
    nullable: true,
    example: 'https://cdn.example.com/thumb.jpg',
    description: 'Optional course thumbnail URL.',
  })
  thumbnailUrl: string | null;
  @ApiProperty({
    nullable: true,
    example: 'https://cdn.example.com/preview.mp4',
    description: 'Optional preview video URL.',
  })
  previewVideoUrl: string | null;
  @ApiProperty({ example: 'DRAFT', description: 'Publication status.' })
  status: string;
  @ApiProperty({ example: false, description: 'Whether the course is free.' })
  isFree: boolean;
  @ApiProperty({ example: 49.99, description: 'Base course price.' })
  basePrice: number;
  @ApiProperty({ example: 4.8, description: 'Average rating score.' })
  ratingAvg: number;
  @ApiProperty({ example: 3200, description: 'Total enrolled learners.' })
  totalEnrollments: number;
  @ApiProperty({
    example: '2026-04-18T09:12:00.000Z',
    description: 'Course creation timestamp.',
  })
  createdAt: Date;
  @ApiProperty({
    example: '2026-04-18T09:12:00.000Z',
    description: 'Course update timestamp.',
  })
  updatedAt: Date;

  static fromEntity(entity: CourseEntity): CourseResponseDto {
    const dto = new CourseResponseDto();
    dto.id = entity.id.toString();
    dto.instructorId = entity.instructorId.toString();
    dto.categoryId = entity.categoryId ? entity.categoryId.toString() : null;
    dto.title = entity.title;
    dto.subtitle = entity.subtitle;
    dto.description = entity.description;
    dto.language = entity.language;
    dto.level = entity.level;
    dto.thumbnailUrl = entity.thumbnailUrl;
    dto.previewVideoUrl = entity.previewVideoUrl;
    dto.status = entity.status;
    dto.isFree = entity.isFree;
    dto.basePrice = entity.basePrice;
    dto.ratingAvg = entity.ratingAvg;
    dto.totalEnrollments = entity.totalEnrollments;
    dto.createdAt = entity.createdAt;
    dto.updatedAt = entity.updatedAt;
    return dto;
  }
}

export class ModuleResponseDto {
  @ApiProperty({ example: '220', description: 'Module unique identifier.' })
  id: string;
  @ApiProperty({ example: '101', description: 'Parent course identifier.' })
  courseId: string;
  @ApiProperty({ example: 'Getting Started', description: 'Module title.' })
  title: string;
  @ApiProperty({
    nullable: true,
    example: 'Introduction and setup topics.',
    description: 'Optional module description.',
  })
  description: string | null;
  @ApiProperty({ example: 1, description: 'Module order in the course.' })
  orderIndex: number;
  @ApiProperty({
    example: false,
    description: 'Whether the module is publicly published.',
  })
  isPublished: boolean;
  @ApiProperty({
    example: '2026-04-18T09:20:00.000Z',
    description: 'Module creation timestamp.',
  })
  createdAt: Date;
  @ApiProperty({
    example: '2026-04-18T09:20:00.000Z',
    description: 'Module update timestamp.',
  })
  updatedAt: Date;
  @ApiProperty({
    type: () => [LessonResponseDto],
    description: 'Ordered lessons within this module.',
    example: [],
  })
  lessons: LessonResponseDto[];

  static fromEntity(entity: ModuleEntity): ModuleResponseDto {
    if (entity.id == null) {
      throw new Error('Cannot map an unsaved module to response DTO.');
    }
    const dto = new ModuleResponseDto();
    dto.id = entity.id.toString();
    dto.courseId = entity.courseId.toString();
    dto.title = entity.title;
    dto.description = entity.description;
    dto.orderIndex = entity.orderIndex;
    dto.isPublished = entity.isPublished;
    dto.createdAt = entity.createdAt;
    dto.updatedAt = entity.updatedAt;
    dto.lessons = [];
    return dto;
  }
}

export class LessonResponseDto {
  @ApiProperty({ example: '410', description: 'Lesson unique identifier.' })
  id: string;
  @ApiProperty({ example: '220', description: 'Parent module identifier.' })
  moduleId: string;
  @ApiProperty({
    example: 'Install Prerequisites',
    description: 'Lesson title.',
  })
  title: string;
  @ApiProperty({ example: 'VIDEO', description: 'Lesson content type.' })
  contentType: string;
  @ApiProperty({
    nullable: true,
    example: 'https://cdn.example.com/lesson.mp4',
    description: 'Optional lesson content URL.',
  })
  contentUrl: string | null;
  @ApiProperty({
    nullable: true,
    example: 420,
    description: 'Optional lesson duration in seconds.',
  })
  durationSecs: number | null;
  @ApiProperty({ example: 1, description: 'Lesson order in module.' })
  orderIndex: number;
  @ApiProperty({
    example: false,
    description: 'Whether lesson is free preview.',
  })
  isPreview: boolean;
  @ApiProperty({
    example: false,
    description: 'Whether lesson is publicly published.',
  })
  isPublished: boolean;
  @ApiProperty({
    example: '2026-04-18T09:25:00.000Z',
    description: 'Lesson creation timestamp.',
  })
  createdAt: Date;
  @ApiProperty({
    example: '2026-04-18T09:25:00.000Z',
    description: 'Lesson update timestamp.',
  })
  updatedAt: Date;

  static fromEntity(entity: LessonEntity): LessonResponseDto {
    if (entity.id == null) {
      throw new Error('Cannot map an unsaved lesson to response DTO.');
    }
    const dto = new LessonResponseDto();
    dto.id = entity.id.toString();
    dto.moduleId = entity.moduleId.toString();
    dto.title = entity.title;
    dto.contentType = entity.contentType;
    dto.contentUrl = entity.contentUrl;
    dto.durationSecs = entity.durationSecs;
    dto.orderIndex = entity.orderIndex;
    dto.isPreview = entity.isPreview;
    dto.isPublished = entity.isPublished;
    dto.createdAt = entity.createdAt;
    dto.updatedAt = entity.updatedAt;
    return dto;
  }
}

export class CourseDetailsResponseDto extends CourseResponseDto {
  @ApiProperty({
    type: () => [ModuleResponseDto],
    description: 'Ordered modules under the course with lessons.',
    example: [],
  })
  modules: ModuleResponseDto[];

  static fromEntities(
    course: CourseEntity,
    modules: ModuleEntity[],
    lessonsByModuleId: Map<string, LessonEntity[]>,
  ): CourseDetailsResponseDto {
    const dto = new CourseDetailsResponseDto();
    Object.assign(dto, CourseResponseDto.fromEntity(course));
    dto.modules = modules.map((module) => {
      const mappedModule = ModuleResponseDto.fromEntity(module);
      const moduleKey = module.id?.toString();
      mappedModule.lessons = (
        (moduleKey ? lessonsByModuleId.get(moduleKey) : []) ?? []
      ).map((lesson) => LessonResponseDto.fromEntity(lesson));
      return mappedModule;
    });
    return dto;
  }
}

export class ListCoursesResponseDto {
  @ApiProperty({
    type: () => [CourseDetailsResponseDto],
    description: 'Current page of courses ordered by id descending.',
  })
  items: CourseDetailsResponseDto[];

  @ApiProperty({
    nullable: true,
    example: '100',
    description:
      'Cursor for the next page. Null when there are no more results.',
  })
  nextCursor: string | null;

  @ApiProperty({
    example: true,
    description: 'Whether another page is available.',
  })
  hasMore: boolean;

  constructor(input: {
    items: CourseDetailsResponseDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }) {
    this.items = input.items;
    this.nextCursor = input.nextCursor;
    this.hasMore = input.hasMore;
  }
}
