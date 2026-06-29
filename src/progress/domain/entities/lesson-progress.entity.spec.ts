import { LessonProgressEntity } from './lesson-progress.entity';

describe('LessonProgressEntity', () => {
  it('stores monotonic watchedSeconds (never decreases)', () => {
    const p = LessonProgressEntity.start({ userId: 'u1', lessonId: 1n });
    p.updateProgress({
      seconds: 10,
      lastPosition: 10,
      courseId: 100n,
      lessonDurationSecs: 100,
    });
    expect(p.watchedSeconds).toBe(10);
    p.updateProgress({
      seconds: 5,
      lastPosition: 5,
      courseId: 100n,
      lessonDurationSecs: 100,
    });
    expect(p.watchedSeconds).toBe(10);
  });

  it('auto-completes at 80% threshold', () => {
    const p = LessonProgressEntity.start({ userId: 'u1', lessonId: 1n });
    p.updateProgress({
      seconds: 79,
      lastPosition: 79,
      courseId: 100n,
      lessonDurationSecs: 100,
    });
    expect(p.completed).toBe(false);
    p.updateProgress({
      seconds: 80,
      lastPosition: 80,
      courseId: 100n,
      lessonDurationSecs: 100,
    });
    expect(p.completed).toBe(true);
    expect(p.completedAt).toBeInstanceOf(Date);
  });

  it('cannot complete twice', () => {
    const p = LessonProgressEntity.start({ userId: 'u1', lessonId: 1n });
    p.markCompleted({ courseId: 100n, now: new Date('2026-01-01T00:00:00.000Z') });
    expect(() =>
      p.markCompleted({ courseId: 100n, now: new Date('2026-01-01T00:00:00.000Z') }),
    ).toThrow('Lesson progress cannot be completed twice.');
  });
});

