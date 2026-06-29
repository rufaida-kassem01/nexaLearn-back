import { DiscussionThreadEntity } from './discussion-thread.entity';
import {
  DiscussionPostAlreadyAcceptedException,
  DiscussionPostNotFoundException,
  DiscussionThreadHiddenException,
} from '../exceptions/discussion.exceptions';

const base = () =>
  DiscussionThreadEntity.create({
    lessonId: 42n,
    courseId: 101n,
    authorId: 'student-1',
    title: 'Why does training diverge?',
    body: 'My loss explodes at lr=1.0',
  });

describe('DiscussionThreadEntity', () => {
  it('create(): starts unresolved, unpinned, with zeroed counters and emits ThreadCreated', () => {
    const t = base();
    expect(t.isResolved).toBe(false);
    expect(t.isPinned).toBe(false);
    expect(t.isHidden).toBe(false);
    expect(t.postCount).toBe(0);
    expect(t.upvoteCount).toBe(0);
    expect(t.pullDomainEvents().map((e) => e.eventName)).toEqual([
      'discussion.thread.created',
    ]);
  });

  describe('addPost()', () => {
    it('creates a post, increments postCount, and emits PostCreated', () => {
      const t = base();
      t.pullDomainEvents(); // drop ThreadCreated

      const post = t.addPost({
        authorId: 'student-2',
        body: 'Lower the learning rate.',
        isInstructorPost: false,
      });

      expect(t.posts).toHaveLength(1);
      expect(t.posts[0]).toBe(post);
      expect(t.postCount).toBe(1);
      expect(post.threadId).toBe(t.id);
      expect(post.isAccepted).toBe(false);

      const events = t.pullDomainEvents();
      expect(events.map((e) => e.eventName)).toEqual(['discussion.post.created']);
      expect((events[0] as any).props).toMatchObject({
        postId: post.id,
        threadId: t.id,
        authorId: 'student-2',
        threadAuthorId: 'student-1',
        isInstructorPost: false,
      });
    });

    it('refuses to add a post to a hidden thread', () => {
      const t = base();
      t.softDelete();
      expect(() =>
        t.addPost({ authorId: 'x', body: 'hi', isInstructorPost: false }),
      ).toThrow(DiscussionThreadHiddenException);
      expect(t.postCount).toBe(0);
    });
  });

  describe('acceptPost()', () => {
    it('marks the post accepted, resolves the thread, and emits PostAccepted', () => {
      const t = base();
      const post = t.addPost({
        authorId: 'instructor-1',
        body: 'Use lr=0.01',
        isInstructorPost: true,
      });
      t.pullDomainEvents();

      t.acceptPost(post.id, 'student-1');

      expect(post.isAccepted).toBe(true);
      expect(t.isResolved).toBe(true);
      const events = t.pullDomainEvents();
      expect(events.map((e) => e.eventName)).toEqual(['discussion.post.accepted']);
      expect((events[0] as any).props).toMatchObject({
        postId: post.id,
        threadId: t.id,
        acceptedByUserId: 'student-1',
      });
    });

    it('throws DiscussionPostNotFoundException for an unknown postId', () => {
      const t = base();
      t.addPost({ authorId: 'a', body: 'b', isInstructorPost: false });
      expect(() => t.acceptPost('does-not-exist', 'student-1')).toThrow(
        DiscussionPostNotFoundException,
      );
      expect(t.isResolved).toBe(false);
    });

    // Documented behavior: acceptPost() is NOT idempotent on the SAME post —
    // re-accepting an already-accepted post throws. Accepting a DIFFERENT post
    // switches the accepted answer (the previous one is cleared).
    it('throws when re-accepting the same already-accepted post', () => {
      const t = base();
      const post = t.addPost({ authorId: 'a', body: 'b', isInstructorPost: false });
      t.acceptPost(post.id, 'student-1');
      t.pullDomainEvents();

      expect(() => t.acceptPost(post.id, 'student-1')).toThrow(
        DiscussionPostAlreadyAcceptedException,
      );
    });

    it('switches the accepted answer to a different post (single-accepted invariant)', () => {
      const t = base();
      const first = t.addPost({ authorId: 'a', body: '1', isInstructorPost: false });
      const second = t.addPost({ authorId: 'b', body: '2', isInstructorPost: true });
      t.acceptPost(first.id, 'student-1');
      t.pullDomainEvents();

      t.acceptPost(second.id, 'student-1');

      expect(first.isAccepted).toBe(false);
      expect(second.isAccepted).toBe(true);
      expect(t.posts.filter((p) => p.isAccepted)).toHaveLength(1);
      expect(t.isResolved).toBe(true);
    });
  });

  describe('upvote()', () => {
    it('increments upvoteCount once per user (idempotent on repeat)', () => {
      const t = base();
      t.upvote('user-9');
      expect(t.upvoteCount).toBe(1);
      t.upvote('user-9'); // same user again → no double count
      expect(t.upvoteCount).toBe(1);
      t.upvote('user-10');
      expect(t.upvoteCount).toBe(2);
    });
  });

  describe('pin()/unpin()', () => {
    it('pins with the pinning user, then unpin reverts', () => {
      const t = base();
      t.pin('instructor-1');
      expect(t.isPinned).toBe(true);
      expect(t.pinnedByUserId).toBe('instructor-1');

      t.unpin();
      expect(t.isPinned).toBe(false);
      expect(t.pinnedByUserId).toBeNull();
    });
  });

  describe('softDelete()', () => {
    it('hides the thread and is idempotent', () => {
      const t = base();
      t.softDelete();
      expect(t.isHidden).toBe(true);
      t.softDelete(); // no throw, stays hidden
      expect(t.isHidden).toBe(true);
    });
  });
});
