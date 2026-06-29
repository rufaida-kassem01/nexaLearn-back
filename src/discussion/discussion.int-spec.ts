import { Test, TestingModule } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../app.module';
import { OutboxProcessorService } from '../events/outbox-processor.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateThreadUseCase } from './application/use-cases/create-thread.use-case';
import { AddPostUseCase } from './application/use-cases/add-post.use-case';
import { AcceptPostUseCase } from './application/use-cases/accept-post.use-case';
import { ListLessonThreadsUseCase } from './application/use-cases/list-lesson-threads.use-case';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';

// The instructor's USER id must equal course.instructorId.toString() — that is
// the established cross-context identity convention (cf. CourseContextPort).
const INSTRUCTOR_NUM = 9001n;
const INSTRUCTOR_USER_ID = INSTRUCTOR_NUM.toString();

describe('Discussion Q&A full flow (integration)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let createThread: CreateThreadUseCase;
  let addPost: AddPostUseCase;
  let acceptPost: AcceptPostUseCase;
  let listThreads: ListLessonThreadsUseCase;
  let outbox: OutboxProcessorService;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma migrate deploy', { stdio: 'inherit' });
  }, 120000);

  afterAll(async () => {
    if (moduleRef) await moduleRef.close();
    await stopTestContainers();
  });

  beforeEach(async () => {
    if (!enabled) return;
    moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    prisma = moduleRef.get(PrismaService);
    createThread = moduleRef.get(CreateThreadUseCase);
    addPost = moduleRef.get(AddPostUseCase);
    acceptPost = moduleRef.get(AcceptPostUseCase);
    listThreads = moduleRef.get(ListLessonThreadsUseCase);
    outbox = moduleRef.get(OutboxProcessorService);
    await clean();
  });

  afterEach(async () => {
    if (!enabled) return;
    await clean();
    await moduleRef.close();
  });

  it('student asks → instructor answers → student accepts → resolved + notified', async () => {
    if (!enabled) return;

    // Arrange: instructor (numeric id), enrolled student, a published lesson.
    await prisma.user.create({
      data: {
        id: INSTRUCTOR_USER_ID,
        username: `instr-${randomUUID().slice(0, 8)}`,
        email: `instr-${randomUUID().slice(0, 8)}@example.com`,
        passwordHash: 'x',
      },
    });
    const studentId = await createLearner();

    const course = await prisma.course.create({
      data: {
        instructorId: INSTRUCTOR_NUM,
        title: `QA Flow ${randomUUID()}`,
        language: 'en',
        level: 'BEGINNER',
        status: 'PUBLISHED',
        isFree: true,
        basePrice: 0,
      },
    });
    const moduleRow = await prisma.module.create({
      data: { courseId: course.id, title: 'M1', orderIndex: 0 },
    });
    const lesson = await prisma.lesson.create({
      data: { moduleId: moduleRow.id, title: 'Lesson 1', orderIndex: 0 },
    });
    await activeEnrollment(studentId, course.id);

    // Act 1: student creates a thread.
    const thread = await createThread.execute({
      lessonId: lesson.id,
      authorId: studentId,
      title: 'How do I tune the learning rate?',
      body: 'My loss diverges.',
    });

    // Act 2: instructor replies (isInstructorPost derived from identity).
    const post = await addPost.execute({
      threadId: thread.id,
      authorId: INSTRUCTOR_USER_ID,
      body: 'Try lr=0.01.',
    });
    const postRow = await prisma.discussionPost.findUnique({ where: { id: post.id } });
    expect(postRow!.isInstructorPost).toBe(true);

    // Assert: the post-created event was written to the outbox.
    const postCreatedEvents = await prisma.outboxEvent.findMany({
      where: { eventName: 'discussion.post.created' },
    });
    expect(postCreatedEvents.length).toBeGreaterThanOrEqual(1);

    // Act 3: student accepts the instructor's answer.
    await acceptPost.execute({
      threadId: thread.id,
      postId: post.id,
      userId: studentId,
    });

    // Assert: thread resolved + post accepted in the database.
    const resolved = await prisma.discussionThread.findUnique({
      where: { id: thread.id },
    });
    expect(resolved!.isResolved).toBe(true);
    const acceptedPost = await prisma.discussionPost.findUnique({
      where: { id: post.id },
    });
    expect(acceptedPost!.isAccepted).toBe(true);

    // Act 4: drain the outbox so in-process handlers run.
    await drainOutbox(4);

    // Assert: the thread author got a QUESTION_ANSWERED in-app notification.
    const notification = await prisma.notification.findFirst({
      where: { userId: studentId, type: 'QUESTION_ANSWERED' },
    });
    expect(notification).not.toBeNull();
    expect(notification!.title).toBe('New reply on your question');

    // Assert: the listing read-model returns the thread, resolved & unpinned.
    const page = await listThreads.execute({
      lessonId: lesson.id,
      userId: studentId,
    });
    const listed = page.items.find((t) => t.id === thread.id);
    expect(listed).toBeDefined();
    expect(listed!.isResolved).toBe(true);
    expect(listed!.isPinned).toBe(false);
    expect(listed!.postCount).toBe(1);
  }, 120000);

  async function createLearner(): Promise<string> {
    const suffix = randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: {
        username: `learner-${suffix}`,
        email: `learner-${suffix}@example.com`,
        passwordHash: 'x',
      },
    });
    return user.id;
  }

  async function activeEnrollment(userId: string, courseId: bigint): Promise<void> {
    await prisma.enrollment.create({
      data: {
        id: randomUUID(),
        userId,
        courseId,
        status: 'ACTIVE',
        activatedAt: new Date(),
      },
    });
  }

  async function drainOutbox(passes: number): Promise<void> {
    for (let i = 0; i < passes; i++) {
      await outbox.tick();
    }
  }

  async function clean() {
    await prisma.notification.deleteMany();
    await prisma.discussionPostUpvote.deleteMany();
    await prisma.discussionThreadUpvote.deleteMany();
    await prisma.discussionPost.deleteMany();
    await prisma.discussionThread.deleteMany();
    await prisma.projectionEventLedger.deleteMany();
    await prisma.processedEvent.deleteMany();
    await prisma.outboxEvent.deleteMany();
    await prisma.enrollment.deleteMany();
    await prisma.lesson.deleteMany();
    await prisma.module.deleteMany();
    await prisma.course.deleteMany();
    await prisma.user.deleteMany();
  }
});
