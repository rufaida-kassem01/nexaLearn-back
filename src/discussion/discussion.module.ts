import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { CoursesModule } from '../courses/courses.module';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { EventsModule } from '../events/events.module';
import { InstructorModule } from '../instructor/instructor.module';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from './domain/repositories/tokens';
import { PrismaDiscussionThreadRepository } from './infrastructure/persistence/prisma-discussion-thread.repository';
import { PrismaCourseContextAdapter } from './infrastructure/access/prisma-course-context.adapter';
import { CreateThreadUseCase } from './application/use-cases/create-thread.use-case';
import { AddPostUseCase } from './application/use-cases/add-post.use-case';
import { AcceptPostUseCase } from './application/use-cases/accept-post.use-case';
import { PinThreadUseCase } from './application/use-cases/pin-thread.use-case';
import { UnpinThreadUseCase } from './application/use-cases/unpin-thread.use-case';
import { UpvoteThreadUseCase } from './application/use-cases/upvote-thread.use-case';
import { UpvotePostUseCase } from './application/use-cases/upvote-post.use-case';
import { ListLessonThreadsUseCase } from './application/use-cases/list-lesson-threads.use-case';
import { ListThreadPostsUseCase } from './application/use-cases/list-thread-posts.use-case';
import { DeleteThreadUseCase } from './application/use-cases/delete-thread.use-case';
import { DiscussionController } from './presentation/controllers/discussion.controller';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    CoursesModule,
    EnrollmentModule,
    EventsModule,
    InstructorModule, // provides RoleReader for admin moderation checks
  ],
  controllers: [DiscussionController],
  providers: [
    PrismaDiscussionThreadRepository,
    {
      provide: DISCUSSION_THREAD_REPOSITORY,
      useExisting: PrismaDiscussionThreadRepository,
    },
    PrismaCourseContextAdapter,
    { provide: COURSE_CONTEXT_PORT, useExisting: PrismaCourseContextAdapter },
    CreateThreadUseCase,
    AddPostUseCase,
    AcceptPostUseCase,
    PinThreadUseCase,
    UnpinThreadUseCase,
    UpvoteThreadUseCase,
    UpvotePostUseCase,
    ListLessonThreadsUseCase,
    ListThreadPostsUseCase,
    DeleteThreadUseCase,
  ],
})
export class DiscussionModule {}
