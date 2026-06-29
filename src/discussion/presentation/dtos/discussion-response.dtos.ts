import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DiscussionThreadResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() lessonId!: string;
  @ApiProperty() courseId!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty() isResolved!: boolean;
  @ApiProperty() isPinned!: boolean;
  @ApiProperty() isHidden!: boolean;
  @ApiProperty() upvoteCount!: number;
  @ApiProperty() postCount!: number;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class DiscussionPostResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() threadId!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty() body!: string;
  @ApiProperty() isInstructorPost!: boolean;
  @ApiProperty() isAccepted!: boolean;
  @ApiProperty() upvoteCount!: number;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class ThreadListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty() authorUsername!: string;
  @ApiProperty() isResolved!: boolean;
  @ApiProperty() isPinned!: boolean;
  @ApiProperty() upvoteCount!: number;
  @ApiProperty() postCount!: number;
  @ApiProperty() createdAt!: string;
}

export class ThreadListResponseDto {
  @ApiProperty({ type: [ThreadListItemDto] }) items!: ThreadListItemDto[];
  @ApiPropertyOptional({ nullable: true, description: 'Cursor for the next page.' })
  nextCursor!: string | null;
}

export class PostListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty() authorUsername!: string;
  @ApiProperty() body!: string;
  @ApiProperty() isInstructorPost!: boolean;
  @ApiProperty() isAccepted!: boolean;
  @ApiProperty() upvoteCount!: number;
  @ApiProperty() createdAt!: string;
}

export class PostListResponseDto {
  @ApiProperty({ type: [PostListItemDto] }) items!: PostListItemDto[];
  @ApiPropertyOptional({ nullable: true }) nextCursor!: string | null;
}

export class ThreadWithPostsResponseDto {
  @ApiProperty({ type: DiscussionThreadResponseDto })
  thread!: DiscussionThreadResponseDto;

  @ApiProperty({ type: PostListResponseDto })
  posts!: PostListResponseDto;
}

export class UpvoteResponseDto {
  @ApiProperty({ description: 'True if this call recorded a new upvote.' })
  upvoted!: boolean;
}
