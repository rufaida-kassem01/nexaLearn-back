import { DiscussionThreadEntity } from '../../domain/entities/discussion-thread.entity';
import {
  DiscussionAccessDeniedException,
  DiscussionPinLimitExceededException,
} from '../../domain/exceptions/discussion.exceptions';
import {
  MAX_PINNED_THREADS_PER_LESSON,
  PinThreadUseCase,
} from './pin-thread.use-case';
import { UnpinThreadUseCase } from './unpin-thread.use-case';

const INSTRUCTOR = 'instructor-1';
const LESSON_ID = 42n;
const COURSE_ID = 101n;

const makeThread = (overrides: Partial<{ isPinned: boolean }> = {}) => {
  const t = DiscussionThreadEntity.create({
    lessonId: LESSON_ID,
    courseId: COURSE_ID,
    authorId: 'student-1',
    title: 'T',
    body: 'B',
  });
  if (overrides.isPinned) t.pin(INSTRUCTOR);
  t.pullDomainEvents();
  return t;
};

describe('PinThreadUseCase', () => {
  let pin: PinThreadUseCase;
  let unpin: UnpinThreadUseCase;
  let threads: any;
  let courseContext: any;

  beforeEach(() => {
    threads = {
      runInTransaction: jest.fn((work: any) => work({})),
      findById: jest.fn(),
      countPinnedByLesson: jest.fn().mockResolvedValue(0),
      save: jest.fn(async (t: DiscussionThreadEntity) => t),
    };
    courseContext = {
      isCourseInstructor: jest
        .fn()
        .mockImplementation(async (_c: bigint, userId: string) => userId === INSTRUCTOR),
    };
    pin = new PinThreadUseCase(threads, courseContext);
    unpin = new UnpinThreadUseCase(threads, courseContext);
  });

  it('instructor pins a thread → isPinned=true', async () => {
    const thread = makeThread();
    threads.findById.mockResolvedValue(thread);

    const result = await pin.execute({ threadId: thread.id, instructorId: INSTRUCTOR });

    expect(result.isPinned).toBe(true);
    expect(threads.save).toHaveBeenCalledWith(thread, expect.anything());
  });

  it('allows pinning when exactly one below the limit (2 already pinned → 3rd allowed)', async () => {
    const thread = makeThread();
    threads.findById.mockResolvedValue(thread);
    threads.countPinnedByLesson.mockResolvedValue(MAX_PINNED_THREADS_PER_LESSON - 1);

    const result = await pin.execute({ threadId: thread.id, instructorId: INSTRUCTOR });

    expect(result.isPinned).toBe(true);
    expect(threads.save).toHaveBeenCalledWith(thread, expect.anything());
  });

  it('throws DiscussionPinLimitExceededException when the lesson already has 3 pinned', async () => {
    const thread = makeThread();
    threads.findById.mockResolvedValue(thread);
    threads.countPinnedByLesson.mockResolvedValue(MAX_PINNED_THREADS_PER_LESSON);

    await expect(
      pin.execute({ threadId: thread.id, instructorId: INSTRUCTOR }),
    ).rejects.toBeInstanceOf(DiscussionPinLimitExceededException);
    expect(threads.save).not.toHaveBeenCalled();
  });

  it('forbids a student from pinning', async () => {
    const thread = makeThread();
    threads.findById.mockResolvedValue(thread);

    await expect(
      pin.execute({ threadId: thread.id, instructorId: 'student-1' }),
    ).rejects.toBeInstanceOf(DiscussionAccessDeniedException);
    expect(threads.save).not.toHaveBeenCalled();
  });

  it('does not re-check the pin limit for an already-pinned thread (idempotent pin)', async () => {
    const thread = makeThread({ isPinned: true });
    threads.findById.mockResolvedValue(thread);
    threads.countPinnedByLesson.mockResolvedValue(MAX_PINNED_THREADS_PER_LESSON);

    const result = await pin.execute({ threadId: thread.id, instructorId: INSTRUCTOR });
    expect(result.isPinned).toBe(true);
    expect(threads.countPinnedByLesson).not.toHaveBeenCalled();
  });

  it('instructor unpins → isPinned=false', async () => {
    const thread = makeThread({ isPinned: true });
    threads.findById.mockResolvedValue(thread);

    const result = await unpin.execute({ threadId: thread.id, instructorId: INSTRUCTOR });

    expect(result.isPinned).toBe(false);
    expect(result.isResolved).toBe(false);
  });
});
