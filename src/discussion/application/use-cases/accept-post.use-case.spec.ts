import { DiscussionThreadEntity } from '../../domain/entities/discussion-thread.entity';
import {
  DiscussionAccessDeniedException,
  DiscussionPostNotFoundException,
} from '../../domain/exceptions/discussion.exceptions';
import { AcceptPostUseCase } from './accept-post.use-case';

const THREAD_AUTHOR = 'student-1';
const INSTRUCTOR = 'instructor-1';
const COURSE_ID = 101n;

/** A thread authored by THREAD_AUTHOR with a single (instructor) post. */
const makeThreadWithPost = () => {
  const thread = DiscussionThreadEntity.create({
    lessonId: 42n,
    courseId: COURSE_ID,
    authorId: THREAD_AUTHOR,
    title: 'T',
    body: 'B',
  });
  const post = thread.addPost({
    authorId: INSTRUCTOR,
    body: 'answer',
    isInstructorPost: true,
  });
  thread.pullDomainEvents();
  return { thread, post };
};

describe('AcceptPostUseCase', () => {
  let useCase: AcceptPostUseCase;
  let threads: any;
  let courseContext: any;

  beforeEach(() => {
    threads = {
      runInTransaction: jest.fn((work: any) => work({})),
      findById: jest.fn(),
      save: jest.fn(async (t: DiscussionThreadEntity) => t),
      savePost: jest.fn(async (p: any) => p),
    };
    courseContext = {
      isCourseInstructor: jest
        .fn()
        .mockImplementation(async (_c: bigint, userId: string) => userId === INSTRUCTOR),
    };
    useCase = new AcceptPostUseCase(threads, courseContext);
  });

  it('lets the thread author accept: post.isAccepted=true, thread.isResolved=true', async () => {
    const { thread, post } = makeThreadWithPost();
    threads.findById.mockResolvedValue(thread);

    await useCase.execute({ threadId: thread.id, postId: post.id, userId: THREAD_AUTHOR });

    expect(post.isAccepted).toBe(true);
    expect(thread.isResolved).toBe(true);
    expect(threads.savePost).toHaveBeenCalledWith(post, expect.anything());
    expect(threads.save).toHaveBeenCalledWith(thread, expect.anything());
  });

  it('lets the course instructor accept even though they are not the thread author', async () => {
    const { thread, post } = makeThreadWithPost();
    threads.findById.mockResolvedValue(thread);

    await useCase.execute({ threadId: thread.id, postId: post.id, userId: INSTRUCTOR });

    expect(post.isAccepted).toBe(true);
    expect(thread.isResolved).toBe(true);
  });

  it('forbids a different student (neither author nor instructor)', async () => {
    const { thread, post } = makeThreadWithPost();
    threads.findById.mockResolvedValue(thread);

    await expect(
      useCase.execute({ threadId: thread.id, postId: post.id, userId: 'stranger' }),
    ).rejects.toBeInstanceOf(DiscussionAccessDeniedException);
    expect(post.isAccepted).toBe(false);
    expect(threads.save).not.toHaveBeenCalled();
  });

  it('throws DiscussionPostNotFoundException for an unknown post', async () => {
    const { thread } = makeThreadWithPost();
    threads.findById.mockResolvedValue(thread);

    await expect(
      useCase.execute({ threadId: thread.id, postId: 'nope', userId: THREAD_AUTHOR }),
    ).rejects.toBeInstanceOf(DiscussionPostNotFoundException);
    expect(threads.save).not.toHaveBeenCalled();
  });
});
