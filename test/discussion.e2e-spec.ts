import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { GlobalExceptionFilter } from '../src/common/http/filters/global-exception.filter';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { EnrollmentStatus } from '../src/enrollment/domain/enrollment-status';
import { ENROLLMENT_ACCESS_PORT } from '../src/enrollment/domain/repositories/tokens';
import { DiscussionThreadEntity } from '../src/discussion/domain/entities/discussion-thread.entity';
import {
  COURSE_CONTEXT_PORT,
  DISCUSSION_THREAD_REPOSITORY,
} from '../src/discussion/domain/repositories/tokens';
import { CreateThreadUseCase } from '../src/discussion/application/use-cases/create-thread.use-case';
import { AddPostUseCase } from '../src/discussion/application/use-cases/add-post.use-case';
import { AcceptPostUseCase } from '../src/discussion/application/use-cases/accept-post.use-case';
import { PinThreadUseCase, MAX_PINNED_THREADS_PER_LESSON } from '../src/discussion/application/use-cases/pin-thread.use-case';
import { UnpinThreadUseCase } from '../src/discussion/application/use-cases/unpin-thread.use-case';
import { UpvoteThreadUseCase } from '../src/discussion/application/use-cases/upvote-thread.use-case';
import { UpvotePostUseCase } from '../src/discussion/application/use-cases/upvote-post.use-case';
import { ListLessonThreadsUseCase } from '../src/discussion/application/use-cases/list-lesson-threads.use-case';
import { ListThreadPostsUseCase } from '../src/discussion/application/use-cases/list-thread-posts.use-case';
import { DeleteThreadUseCase } from '../src/discussion/application/use-cases/delete-thread.use-case';
import { DiscussionController } from '../src/discussion/presentation/controllers/discussion.controller';

const LESSON_ID = '42';
const COURSE_ID = 101n;
const STUDENT = 'student-1';
const OTHER_STUDENT = 'student-2';
const INSTRUCTOR = 'instructor-1';
const STRANGER = 'stranger-1';

// e2e through HTTP + validation + global exception filter. Real authorization
// use-cases run against mocked repositories/ports; the JWT guard is stubbed to
// the caller named in the `x-test-user` header.
describe('DiscussionController (e2e)', () => {
  let app: INestApplication;
  let threadRepo: any;
  let enrollmentAccess: any;
  let courseContext: any;

  const makeThread = (authorId: string, withPost = false) => {
    const t = DiscussionThreadEntity.create({
      lessonId: BigInt(LESSON_ID),
      courseId: COURSE_ID,
      authorId,
      title: 'T',
      body: 'B',
    });
    const post = withPost
      ? t.addPost({ authorId: INSTRUCTOR, body: 'answer', isInstructorPost: true })
      : null;
    t.pullDomainEvents();
    return { thread: t, post };
  };

  beforeAll(async () => {
    threadRepo = {
      runInTransaction: jest.fn((work: any) => work({})),
      countOpenByAuthorAndLesson: jest.fn().mockResolvedValue(0),
      countPinnedByLesson: jest.fn().mockResolvedValue(0),
      create: jest.fn(async (t: DiscussionThreadEntity) => t),
      save: jest.fn(async (t: DiscussionThreadEntity) => t),
      savePost: jest.fn(async (p: any) => p),
      findById: jest.fn(),
      findByLesson: jest.fn().mockResolvedValue({ items: [], nextCursor: null }),
    };
    enrollmentAccess = {
      getEnrollmentStatus: jest.fn(),
      isEnrolled: jest.fn(),
    };
    courseContext = {
      getLessonContext: jest
        .fn()
        .mockResolvedValue({ courseId: COURSE_ID, lessonTitle: 'Lesson' }),
      getInstructorUserId: jest.fn().mockResolvedValue(INSTRUCTOR),
      isCourseInstructor: jest
        .fn()
        .mockImplementation(async (_c: bigint, userId: string) => userId === INSTRUCTOR),
    };

    const stub = { execute: jest.fn() };
    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [DiscussionController],
      providers: [
        CreateThreadUseCase,
        AcceptPostUseCase,
        PinThreadUseCase,
        ListLessonThreadsUseCase,
        { provide: AddPostUseCase, useValue: stub },
        { provide: UnpinThreadUseCase, useValue: stub },
        { provide: UpvoteThreadUseCase, useValue: stub },
        { provide: UpvotePostUseCase, useValue: stub },
        { provide: ListThreadPostsUseCase, useValue: stub },
        { provide: DeleteThreadUseCase, useValue: stub },
        { provide: DISCUSSION_THREAD_REPOSITORY, useValue: threadRepo },
        { provide: ENROLLMENT_ACCESS_PORT, useValue: enrollmentAccess },
        { provide: COURSE_CONTEXT_PORT, useValue: courseContext },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          req.user = { sub: (req.headers['x-test-user'] as string) ?? STUDENT };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    // ACTIVE for the enrolled students, nothing for the stranger.
    enrollmentAccess.getEnrollmentStatus.mockImplementation(async (userId: string) =>
      userId === STUDENT || userId === OTHER_STUDENT ? EnrollmentStatus.ACTIVE : null,
    );
    threadRepo.countPinnedByLesson.mockResolvedValue(0);
    threadRepo.findByLesson.mockResolvedValue({ items: [], nextCursor: null });
  });

  describe('POST /lessons/:lessonId/discussions', () => {
    it('201 — enrolled student creates a thread', async () => {
      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${LESSON_ID}/discussions`)
        .set('x-test-user', STUDENT)
        .send({ title: 'A real question', body: 'Details here' })
        .expect(201);

      expect(body).toMatchObject({
        lessonId: LESSON_ID,
        courseId: '101',
        authorId: STUDENT,
        title: 'A real question',
        isResolved: false,
        isPinned: false,
      });
    });

    it('403 — caller without an active enrollment is forbidden', async () => {
      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${LESSON_ID}/discussions`)
        .set('x-test-user', STRANGER)
        .send({ title: 'A real question', body: 'Details here' })
        .expect(403);

      expect(body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('GET /lessons/:lessonId/discussions', () => {
    it('200 — returns the listing shape', async () => {
      threadRepo.findByLesson.mockResolvedValue({
        items: [
          {
            id: 'thread-1',
            title: 'Pinned Q',
            authorId: STUDENT,
            authorUsername: 'student_one',
            isResolved: false,
            isPinned: true,
            upvoteCount: 3,
            postCount: 2,
            createdAt: new Date('2026-06-01T00:00:00.000Z'),
          },
        ],
        nextCursor: null,
      });

      const { body } = await request(app.getHttpServer())
        .get(`/lessons/${LESSON_ID}/discussions`)
        .set('x-test-user', STUDENT)
        .expect(200);

      expect(body.nextCursor).toBeNull();
      expect(body.items).toHaveLength(1);
      expect(body.items[0]).toMatchObject({
        id: 'thread-1',
        authorUsername: 'student_one',
        isPinned: true,
        upvoteCount: 3,
        postCount: 2,
        createdAt: '2026-06-01T00:00:00.000Z',
      });
    });
  });

  describe('POST accept', () => {
    it('403 — a non-author, non-instructor cannot accept', async () => {
      const { thread, post } = makeThread(STUDENT, true); // authored by STUDENT
      threadRepo.findById.mockResolvedValue(thread);

      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${LESSON_ID}/discussions/${thread.id}/posts/${post!.id}/accept`)
        .set('x-test-user', OTHER_STUDENT) // enrolled, but not author/instructor
        .expect(403);

      expect(body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('POST pin', () => {
    it('403 — a student cannot pin', async () => {
      const { thread } = makeThread(STUDENT);
      threadRepo.findById.mockResolvedValue(thread);

      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${LESSON_ID}/discussions/${thread.id}/pin`)
        .set('x-test-user', STUDENT)
        .expect(403);

      expect(body.error.code).toBe('FORBIDDEN');
    });

    it('200 — the instructor can pin', async () => {
      const { thread } = makeThread(STUDENT);
      threadRepo.findById.mockResolvedValue(thread);

      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${LESSON_ID}/discussions/${thread.id}/pin`)
        .set('x-test-user', INSTRUCTOR)
        .expect(200);

      expect(body.isPinned).toBe(true);
    });

    it('409 — pinning beyond the per-lesson limit is rejected', async () => {
      const { thread } = makeThread(STUDENT);
      threadRepo.findById.mockResolvedValue(thread);
      threadRepo.countPinnedByLesson.mockResolvedValue(MAX_PINNED_THREADS_PER_LESSON);

      const { body } = await request(app.getHttpServer())
        .post(`/lessons/${LESSON_ID}/discussions/${thread.id}/pin`)
        .set('x-test-user', INSTRUCTOR)
        .expect(409);

      expect(body.error.code).toBe('DISCUSSION_LIMIT_EXCEEDED');
    });
  });
});
