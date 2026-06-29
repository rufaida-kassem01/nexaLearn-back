import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import {
  PostListCursor,
  ThreadListCursor,
} from '../../domain/repositories/discussion-thread.repository';
import { CreateThreadUseCase } from '../../application/use-cases/create-thread.use-case';
import { AddPostUseCase } from '../../application/use-cases/add-post.use-case';
import { AcceptPostUseCase } from '../../application/use-cases/accept-post.use-case';
import { PinThreadUseCase } from '../../application/use-cases/pin-thread.use-case';
import { UnpinThreadUseCase } from '../../application/use-cases/unpin-thread.use-case';
import { UpvoteThreadUseCase } from '../../application/use-cases/upvote-thread.use-case';
import { UpvotePostUseCase } from '../../application/use-cases/upvote-post.use-case';
import { ListLessonThreadsUseCase } from '../../application/use-cases/list-lesson-threads.use-case';
import { ListThreadPostsUseCase } from '../../application/use-cases/list-thread-posts.use-case';
import { DeleteThreadUseCase } from '../../application/use-cases/delete-thread.use-case';
import {
  AddPostDto,
  CreateThreadDto,
  ListPostsQueryDto,
  ListThreadsQueryDto,
} from '../dtos/discussion-request.dtos';
import {
  DiscussionPostResponseDto,
  DiscussionThreadResponseDto,
  ThreadListResponseDto,
  ThreadWithPostsResponseDto,
  UpvoteResponseDto,
} from '../dtos/discussion-response.dtos';

@ApiTags('Discussions')
@ApiBearerAuth('bearer')
@UseGuards(JwtAuthGuard)
@Controller('lessons/:lessonId/discussions')
export class DiscussionController {
  constructor(
    private readonly createThread: CreateThreadUseCase,
    private readonly addPost: AddPostUseCase,
    private readonly acceptPost: AcceptPostUseCase,
    private readonly pinThread: PinThreadUseCase,
    private readonly unpinThread: UnpinThreadUseCase,
    private readonly upvoteThread: UpvoteThreadUseCase,
    private readonly upvotePost: UpvotePostUseCase,
    private readonly listThreads: ListLessonThreadsUseCase,
    private readonly listPosts: ListThreadPostsUseCase,
    private readonly deleteThread: DeleteThreadUseCase,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List discussion threads for a lesson (enrolled/instructor)' })
  @ApiParam({ name: 'lessonId', example: '42' })
  @ApiOkResponse({ type: ThreadListResponseDto })
  async list(
    @Param('lessonId') lessonIdRaw: string,
    @Query() query: ListThreadsQueryDto,
    @CurrentUser() user: { sub: string },
  ): Promise<ThreadListResponseDto> {
    const lessonId = this.parseLessonId(lessonIdRaw);
    const page = await this.listThreads.execute({
      lessonId,
      userId: user.sub,
      cursor: this.decodeCursor(query.cursor),
      limit: query.limit,
      unresolvedOnly: query.unresolvedOnly,
    });
    return {
      items: page.items.map((i) => ({
        ...i,
        createdAt: i.createdAt.toISOString(),
      })),
      nextCursor: this.encodeCursor(page.nextCursor),
    };
  }

  @Post()
  @ApiOperation({ summary: 'Create a discussion thread (enrolled only)' })
  @ApiParam({ name: 'lessonId', example: '42' })
  @ApiCreatedResponse({ type: DiscussionThreadResponseDto })
  async create(
    @Param('lessonId') lessonIdRaw: string,
    @Body() dto: CreateThreadDto,
    @CurrentUser() user: { sub: string },
  ): Promise<DiscussionThreadResponseDto> {
    const lessonId = this.parseLessonId(lessonIdRaw);
    return this.createThread.execute({
      lessonId,
      authorId: user.sub,
      title: dto.title,
      body: dto.body,
    });
  }

  @Get(':threadId')
  @ApiOperation({ summary: 'Get a thread with its posts' })
  @ApiParam({ name: 'lessonId', example: '42' })
  @ApiParam({ name: 'threadId', example: 'b1f0…' })
  @ApiOkResponse({ type: ThreadWithPostsResponseDto })
  async getThread(
    @Param('threadId') threadId: string,
    @Query() query: ListPostsQueryDto,
    @CurrentUser() user: { sub: string },
  ): Promise<ThreadWithPostsResponseDto> {
    const result = await this.listPosts.execute({
      threadId,
      userId: user.sub,
      cursor: this.decodeCursor(query.cursor),
      limit: query.limit,
    });
    return {
      thread: result.thread,
      posts: {
        items: result.posts.items.map((i) => ({
          ...i,
          createdAt: i.createdAt.toISOString(),
        })),
        nextCursor: this.encodeCursor(result.posts.nextCursor),
      },
    };
  }

  @Post(':threadId/posts')
  @ApiOperation({ summary: 'Reply to a thread (enrolled or course instructor)' })
  @ApiCreatedResponse({ type: DiscussionPostResponseDto })
  async reply(
    @Param('threadId') threadId: string,
    @Body() dto: AddPostDto,
    @CurrentUser() user: { sub: string },
  ): Promise<DiscussionPostResponseDto> {
    return this.addPost.execute({ threadId, authorId: user.sub, body: dto.body });
  }

  @Post(':threadId/posts/:postId/accept')
  @HttpCode(204)
  @ApiOperation({ summary: 'Accept an answer (thread author or instructor)' })
  @ApiNoContentResponse({ description: 'Answer accepted; thread resolved.' })
  async accept(
    @Param('threadId') threadId: string,
    @Param('postId') postId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<void> {
    await this.acceptPost.execute({ threadId, postId, userId: user.sub });
  }

  @Post(':threadId/pin')
  @HttpCode(200)
  @ApiOperation({ summary: 'Pin a thread (course instructor only)' })
  @ApiOkResponse({ type: DiscussionThreadResponseDto })
  async pin(
    @Param('threadId') threadId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<DiscussionThreadResponseDto> {
    return this.pinThread.execute({ threadId, instructorId: user.sub });
  }

  @Post(':threadId/unpin')
  @HttpCode(200)
  @ApiOperation({ summary: 'Unpin a thread (course instructor only)' })
  @ApiOkResponse({ type: DiscussionThreadResponseDto })
  async unpin(
    @Param('threadId') threadId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<DiscussionThreadResponseDto> {
    return this.unpinThread.execute({ threadId, instructorId: user.sub });
  }

  @Post(':threadId/upvote')
  @HttpCode(200)
  @ApiOperation({ summary: 'Upvote a thread' })
  @ApiOkResponse({ type: UpvoteResponseDto })
  async upvoteThreadEndpoint(
    @Param('threadId') threadId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<UpvoteResponseDto> {
    return this.upvoteThread.execute({ threadId, userId: user.sub });
  }

  @Post(':threadId/posts/:postId/upvote')
  @HttpCode(200)
  @ApiOperation({ summary: 'Upvote a post' })
  @ApiOkResponse({ type: UpvoteResponseDto })
  async upvotePostEndpoint(
    @Param('threadId') threadId: string,
    @Param('postId') postId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<UpvoteResponseDto> {
    return this.upvotePost.execute({ threadId, postId, userId: user.sub });
  }

  @Delete(':threadId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Soft-delete a thread (course instructor or admin)' })
  @ApiNoContentResponse({ description: 'Thread hidden.' })
  async remove(
    @Param('threadId') threadId: string,
    @CurrentUser() user: { sub: string },
  ): Promise<void> {
    await this.deleteThread.execute({ threadId, userId: user.sub });
  }

  private parseLessonId(value: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException('lessonId must be a numeric string');
    }
    return BigInt(value);
  }

  /** Cursor is an opaque base64 of `${createdAtISO}|${id}`. */
  private encodeCursor(
    cursor: ThreadListCursor | PostListCursor | null,
  ): string | null {
    if (!cursor) return null;
    return Buffer.from(
      `${cursor.createdAt.toISOString()}|${cursor.id}`,
      'utf8',
    ).toString('base64url');
  }

  private decodeCursor(
    raw?: string,
  ): { createdAt: Date; id: string } | null {
    if (!raw) return null;
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    const sep = decoded.lastIndexOf('|');
    if (sep <= 0) {
      throw new BadRequestException('Invalid cursor.');
    }
    const createdAt = new Date(decoded.slice(0, sep));
    const id = decoded.slice(sep + 1);
    if (Number.isNaN(createdAt.getTime()) || !id) {
      throw new BadRequestException('Invalid cursor.');
    }
    return { createdAt, id };
  }
}
