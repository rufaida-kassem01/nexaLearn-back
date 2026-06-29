import { ApiProperty } from '@nestjs/swagger';

export class ReviewResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() courseId!: string;
  @ApiProperty({ example: 5 }) rating!: number;
  @ApiProperty({ nullable: true }) title!: string | null;
  @ApiProperty({ nullable: true }) body!: string | null;
  @ApiProperty({ example: 'PUBLISHED' }) status!: string;
  @ApiProperty({ nullable: true }) editedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class CourseReviewsResponseDto {
  @ApiProperty({ type: [ReviewResponseDto] }) items!: ReviewResponseDto[];
  @ApiProperty({ example: 42 }) total!: number;
  @ApiProperty({ example: 1 }) page!: number;
  @ApiProperty({ example: 20 }) pageSize!: number;
}
