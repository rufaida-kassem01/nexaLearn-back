import { ApiProperty } from '@nestjs/swagger';

export class UpdateLessonProgressResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() lessonId!: string;
  @ApiProperty({ example: 120 }) watchedSeconds!: number;
  @ApiProperty() completed!: boolean;
  @ApiProperty({ example: 120 }) lastPosition!: number;
  @ApiProperty({ nullable: true }) completedAt!: string | null;
  @ApiProperty() updatedAt!: string;
}

export class LessonProgressResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() lessonId!: string;
  @ApiProperty() watchedSeconds!: number;
  @ApiProperty() completed!: boolean;
  @ApiProperty() lastPosition!: number;
  @ApiProperty({ nullable: true }) completedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class CourseProgressResponseDto {
  @ApiProperty() userId!: string;
  @ApiProperty() courseId!: string;
  @ApiProperty() totalLessons!: number;
  @ApiProperty() completedLessons!: number;
  @ApiProperty({ example: 50 }) progressPercentage!: number;
  @ApiProperty() updatedAt!: string;
}

export class ResumeResponseDto {
  @ApiProperty() userId!: string;
  @ApiProperty() courseId!: string;
  @ApiProperty() lastLessonId!: string;
  @ApiProperty({ example: 120 }) lastPosition!: number;
  @ApiProperty() updatedAt!: string;
}

