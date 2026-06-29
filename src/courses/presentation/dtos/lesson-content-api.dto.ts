import { ApiProperty } from '@nestjs/swagger';

export class LessonForUserApiDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  moduleId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  contentType!: string;

  @ApiProperty({ nullable: true })
  contentUrl!: string | null;

  @ApiProperty({ nullable: true })
  durationSecs!: number | null;

  @ApiProperty()
  orderIndex!: number;

  @ApiProperty()
  isPreview!: boolean;

  @ApiProperty()
  isPublished!: boolean;
}

export class CourseContentLessonApiDto {
  @ApiProperty()
  title!: string;

  @ApiProperty()
  locked!: boolean;

  @ApiProperty({
    description:
      'True when the lesson is a free preview (accessible without enrollment).',
  })
  isPreview!: boolean;
}

export class CourseContentModuleApiDto {
  @ApiProperty()
  title!: string;

  @ApiProperty({ type: [CourseContentLessonApiDto] })
  lessons!: CourseContentLessonApiDto[];
}

export class CourseContentForUserApiDto {
  @ApiProperty({ type: [CourseContentModuleApiDto] })
  modules!: CourseContentModuleApiDto[];
}
