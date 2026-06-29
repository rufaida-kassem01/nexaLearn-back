import {
  INestApplication,
  ValidationPipe,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { DiscussionController } from '../src/discussion/presentation/controllers/discussion.controller';
import { CreateThreadUseCase } from '../src/discussion/application/use-cases/create-thread.use-case';
import { AddPostUseCase } from '../src/discussion/application/use-cases/add-post.use-case';
import { AcceptPostUseCase } from '../src/discussion/application/use-cases/accept-post.use-case';
import { PinThreadUseCase } from '../src/discussion/application/use-cases/pin-thread.use-case';
import { UnpinThreadUseCase } from '../src/discussion/application/use-cases/unpin-thread.use-case';
import { UpvoteThreadUseCase } from '../src/discussion/application/use-cases/upvote-thread.use-case';
import { UpvotePostUseCase } from '../src/discussion/application/use-cases/upvote-post.use-case';
import { ListLessonThreadsUseCase } from '../src/discussion/application/use-cases/list-lesson-threads.use-case';
import { ListThreadPostsUseCase } from '../src/discussion/application/use-cases/list-thread-posts.use-case';
import { DeleteThreadUseCase } from '../src/discussion/application/use-cases/delete-thread.use-case';

describe('Discussion Extra (e2e) — backend-only endpoints', () => {
  let app: INestApplication;

  const mockCreateThread = { execute: jest.fn() };
  const mockAddPost = { execute: jest.fn() };
  const mockAcceptPost = { execute: jest.fn() };
  const mockPinThread = { execute: jest.fn() };
  const mockUnpinThread = { execute: jest.fn() };
  const mockUpvoteThread = { execute: jest.fn() };
  const mockUpvotePost = { execute: jest.fn() };
  const mockListThreads = { execute: jest.fn() };
  const mockListPosts = { execute: jest.fn() };
  const mockDeleteThread = { execute: jest.fn() };

  const threadId = 'thread-abc-123';
  const postId = 'post-xyz-789';
  const lessonId = '42';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [DiscussionController],
      providers: [
        { provide: CreateThreadUseCase, useValue: mockCreateThread },
        { provide: AddPostUseCase, useValue: mockAddPost },
        { provide: AcceptPostUseCase, useValue: mockAcceptPost },
        { provide: PinThreadUseCase, useValue: mockPinThread },
        { provide: UnpinThreadUseCase, useValue: mockUnpinThread },
        { provide: UpvoteThreadUseCase, useValue: mockUpvoteThread },
        { provide: UpvotePostUseCase, useValue: mockUpvotePost },
        { provide: ListLessonThreadsUseCase, useValue: mockListThreads },
        { provide: ListThreadPostsUseCase, useValue: mockListPosts },
        { provide: DeleteThreadUseCase, useValue: mockDeleteThread },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          if (!req.headers.authorization) throw new UnauthorizedException();
          req.user = { sub: 'user-1' };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateThread.execute.mockResolvedValue({
      id: threadId,
      lessonId: BigInt(lessonId),
      authorId: 'user-1',
      title: 'Test thread',
      body: 'Test body',
      isPinned: false,
      isResolved: false,
      createdAt: new Date(),
    });
    mockAddPost.execute.mockResolvedValue({
      id: postId,
      threadId,
      authorId: 'user-1',
      body: 'Test reply',
      isAccepted: false,
      createdAt: new Date(),
    });
    mockUnpinThread.execute.mockResolvedValue({
      id: threadId,
      isPinned: false,
    });
    mockUpvoteThread.execute.mockResolvedValue({ upvotes: 3 });
    mockUpvotePost.execute.mockResolvedValue({ upvotes: 5 });
    mockListPosts.execute.mockResolvedValue({
      thread: { id: threadId, title: 'Test' },
      posts: { items: [], nextCursor: null },
    });
    mockDeleteThread.execute.mockResolvedValue(undefined);
  });

  describe('GET /lessons/:lessonId/discussions/:threadId', () => {
    it('200 — returns thread with posts', async () => {
      const { body } = await request(app.getHttpServer())
        .get(`/lessons/${lessonId}/discussions/${threadId}`)
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.thread.id).toBe(threadId);
      expect(body.posts.items).toEqual([]);
      expect(mockListPosts.execute).toHaveBeenCalledWith({
        threadId,
        userId: 'user-1',
        cursor: null,
        limit: undefined,
      });
    });
  });

  describe('POST /lessons/:lessonId/discussions/:threadId/posts', () => {
    it('201 — replies to a thread', async () => {
      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${lessonId}/discussions/${threadId}/posts`)
        .set('Authorization', 'Bearer token')
        .send({ body: 'Great answer!' })
        .expect(201);

      expect(body.id).toBe(postId);
      expect(mockAddPost.execute).toHaveBeenCalledWith({
        threadId,
        authorId: 'user-1',
        body: 'Great answer!',
      });
    });

    it('400 — rejects empty body', () =>
      request(app.getHttpServer())
        .post(`/lessons/${lessonId}/discussions/${threadId}/posts`)
        .set('Authorization', 'Bearer token')
        .send({})
        .expect(400));
  });

  describe('POST /lessons/:lessonId/discussions/:threadId/unpin', () => {
    it('200 — unpins a thread', async () => {
      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${lessonId}/discussions/${threadId}/unpin`)
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.isPinned).toBe(false);
      expect(mockUnpinThread.execute).toHaveBeenCalledWith({
        threadId,
        instructorId: 'user-1',
      });
    });
  });

  describe('POST /lessons/:lessonId/discussions/:threadId/upvote', () => {
    it('200 — upvotes a thread', async () => {
      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${lessonId}/discussions/${threadId}/upvote`)
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.upvotes).toBe(3);
    });
  });

  describe('POST /lessons/:lessonId/discussions/:threadId/posts/:postId/upvote', () => {
    it('200 — upvotes a post', async () => {
      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${lessonId}/discussions/${threadId}/posts/${postId}/upvote`)
        .set('Authorization', 'Bearer token')
        .expect(200);

      expect(body.upvotes).toBe(5);
      expect(mockUpvotePost.execute).toHaveBeenCalledWith({
        threadId,
        postId,
        userId: 'user-1',
      });
    });
  });

  describe('DELETE /lessons/:lessonId/discussions/:threadId', () => {
    it('204 — soft-deletes a thread', async () => {
      await request(app.getHttpServer())
        .delete(`/lessons/${lessonId}/discussions/${threadId}`)
        .set('Authorization', 'Bearer token')
        .expect(204);

      expect(mockDeleteThread.execute).toHaveBeenCalledWith({
        threadId,
        userId: 'user-1',
      });
    });
  });
});
