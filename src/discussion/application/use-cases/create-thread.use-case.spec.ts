import { ForbiddenException } from '@nestjs/common';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { DiscussionThreadEntity } from '../../domain/entities/discussion-thread.entity';
import { DiscussionThreadLimitExceededException } from '../../domain/exceptions/discussion.exceptions';
import {
  CreateThreadUseCase,
  MAX_OPEN_THREADS_PER_STUDENT_PER_LESSON,
} from './create-thread.use-case';

const LESSON_ID = 42n;
const COURSE_ID = 101n;
const USER_ID = 'student-1';

describe('CreateThreadUseCase', () => {
  let useCase: CreateThreadUseCase;
  let threads: any;
  let enrollmentAccess: any;
  let courseContext: any;

  beforeEach(() => {
    threads = {
      runInTransaction: jest.fn((work: any) => work({})),
      countOpenByAuthorAndLesson: jest.fn().mockResolvedValue(0),
      create: jest.fn(async (thread: DiscussionThreadEntity) => thread),
    };
    enrollmentAccess = {
      getEnrollmentStatus: jest.fn().mockResolvedValue(EnrollmentStatus.ACTIVE),
    };
    courseContext = {
      getLessonContext: jest
        .fn()
        .mockResolvedValue({ courseId: COURSE_ID, lessonTitle: 'Lesson' }),
    };
    useCase = new CreateThreadUseCase(threads, enrollmentAccess, courseContext);
  });

  const run = () =>
    useCase.execute({
      lessonId: LESSON_ID,
      authorId: USER_ID,
      title: 'Title',
      body: 'Body',
    });

  it('happy path: enrolled student creates a thread carrying ThreadCreated', async () => {
    const result = await run();

    expect(result).toMatchObject({
      lessonId: '42',
      courseId: '101',
      authorId: USER_ID,
      title: 'Title',
      isResolved: false,
      isPinned: false,
    });
    expect(threads.create).toHaveBeenCalledTimes(1);
    const saved: DiscussionThreadEntity = threads.create.mock.calls[0][0];
    expect(saved.pullDomainEvents().map((e) => e.eventName)).toEqual([
      'discussion.thread.created',
    ]);
  });

  it('creates with isResolved=false and isPinned=false', async () => {
    const result = await run();
    expect(result.isResolved).toBe(false);
    expect(result.isPinned).toBe(false);
  });

  it.each([null, EnrollmentStatus.PENDING, EnrollmentStatus.CANCELLED, EnrollmentStatus.REFUNDED])(
    'rejects a non-ACTIVE (%p) user with Forbidden and never creates',
    async (status) => {
      enrollmentAccess.getEnrollmentStatus.mockResolvedValue(status);
      await expect(run()).rejects.toBeInstanceOf(ForbiddenException);
      expect(threads.create).not.toHaveBeenCalled();
    },
  );

  it('throws the lesson limit error when the student already has 5 open threads', async () => {
    threads.countOpenByAuthorAndLesson.mockResolvedValue(
      MAX_OPEN_THREADS_PER_STUDENT_PER_LESSON,
    );
    await expect(run()).rejects.toBeInstanceOf(
      DiscussionThreadLimitExceededException,
    );
    expect(threads.create).not.toHaveBeenCalled();
  });

  it('404s when the lesson does not exist (never checks enrollment)', async () => {
    courseContext.getLessonContext.mockResolvedValue(null);
    await expect(run()).rejects.toThrow('Lesson not found.');
    expect(enrollmentAccess.getEnrollmentStatus).not.toHaveBeenCalled();
  });
});
