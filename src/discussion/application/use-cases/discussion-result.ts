import { DiscussionThreadEntity } from '../../domain/entities/discussion-thread.entity';
import { DiscussionPostEntity } from '../../domain/entities/discussion-post.entity';

/** Application-layer DTO for a thread aggregate (write-side responses). */
export interface DiscussionThreadDto {
  id: string;
  lessonId: string;
  courseId: string;
  authorId: string;
  title: string;
  body: string;
  isResolved: boolean;
  isPinned: boolean;
  isHidden: boolean;
  upvoteCount: number;
  postCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DiscussionPostDto {
  id: string;
  threadId: string;
  authorId: string;
  body: string;
  isInstructorPost: boolean;
  isAccepted: boolean;
  upvoteCount: number;
  createdAt: string;
  updatedAt: string;
}

export function toThreadDto(thread: DiscussionThreadEntity): DiscussionThreadDto {
  return {
    id: thread.id,
    lessonId: thread.lessonId.toString(),
    courseId: thread.courseId.toString(),
    authorId: thread.authorId,
    title: thread.title,
    body: thread.body,
    isResolved: thread.isResolved,
    isPinned: thread.isPinned,
    isHidden: thread.isHidden,
    upvoteCount: thread.upvoteCount,
    postCount: thread.postCount,
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
  };
}

export function toPostDto(post: DiscussionPostEntity): DiscussionPostDto {
  return {
    id: post.id,
    threadId: post.threadId,
    authorId: post.authorId,
    body: post.body,
    isInstructorPost: post.isInstructorPost,
    isAccepted: post.isAccepted,
    upvoteCount: post.upvoteCount,
    createdAt: post.createdAt.toISOString(),
    updatedAt: post.updatedAt.toISOString(),
  };
}
