import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { QuizAttemptStatus } from '../../domain/quiz-attempt-status';
import { QuizAttemptAutoSubmitJob } from './quiz-attempt-auto-submit.job';

function makeQuiz(): QuizEntity {
  return new QuizEntity({
    id: 1n, lessonId: 5001n, title: 'Quiz', description: null, passingScore: 70,
    totalMarks: 1, timeLimitMins: 30, maxAttempts: null, isPublished: true,
    createdAt: new Date(), updatedAt: new Date(), questions: [],
  });
}

function makeAttempt(expiresAt: Date | null): QuizAttemptEntity {
  return new QuizAttemptEntity({
    id: `attempt-${Math.abs(expiresAt?.getTime() ?? 0)}`,
    quizId: 1n,
    userId: 'student-1',
    status: QuizAttemptStatus.IN_PROGRESS,
    score: 0,
    isPassed: false,
    startedAt: new Date(),
    completedAt: null,
    expiresAt,
    answers: [],
  });
}

describe('QuizAttemptAutoSubmitJob', () => {
  let attempts: any;
  let quizzes: any;
  let finalizer: { finalize: jest.Mock };
  let job: QuizAttemptAutoSubmitJob;

  beforeEach(() => {
    attempts = { findTimedOut: jest.fn().mockResolvedValue([]) };
    quizzes = { findById: jest.fn().mockResolvedValue(makeQuiz()) };
    finalizer = { finalize: jest.fn().mockResolvedValue(undefined) };
    job = new QuizAttemptAutoSubmitJob(attempts, quizzes, finalizer as any);
  });

  it('auto-submits an attempt whose expiresAt is in the past (~2 min ago)', async () => {
    const expired = makeAttempt(new Date(Date.now() - 120_000)); // 2 minutes ago
    attempts.findTimedOut.mockResolvedValue([expired]);

    await job.tick();

    expect(finalizer.finalize).toHaveBeenCalledTimes(1);
    expect(finalizer.finalize).toHaveBeenCalledWith(expired, expect.any(QuizEntity));
  });

  it('queries with a cutoff 30s in the past (grace window)', async () => {
    const before = Date.now();
    await job.tick();

    const cutoff: Date = attempts.findTimedOut.mock.calls[0][0];
    // cutoff ≈ now - 30s, so it is in the past relative to "before".
    expect(cutoff.getTime()).toBeLessThanOrEqual(before - 29_000);
    expect(cutoff.getTime()).toBeGreaterThanOrEqual(before - 31_000);
  });

  it('does nothing when no attempts are past expiry', async () => {
    attempts.findTimedOut.mockResolvedValue([]);

    await job.tick();

    expect(finalizer.finalize).not.toHaveBeenCalled();
  });

  it('skips an attempt whose quiz no longer exists, without finalizing', async () => {
    attempts.findTimedOut.mockResolvedValue([makeAttempt(new Date(Date.now() - 120_000))]);
    quizzes.findById.mockResolvedValue(null);

    await job.tick();

    expect(finalizer.finalize).not.toHaveBeenCalled();
  });

  it('isolates a per-attempt failure and still processes the rest', async () => {
    const a = makeAttempt(new Date(Date.now() - 120_000));
    const b = makeAttempt(new Date(Date.now() - 121_000));
    attempts.findTimedOut.mockResolvedValue([a, b]);
    finalizer.finalize.mockRejectedValueOnce(new Error('lost a race')); // first one fails

    await job.tick();

    // Both were attempted; the failure on `a` did not abort the loop for `b`.
    expect(finalizer.finalize).toHaveBeenCalledTimes(2);
  });
});
