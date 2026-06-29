import { QuizAttemptStatus } from '../quiz-attempt-status';
import { QuizAttemptNotInProgressException } from '../exceptions/assessment.exceptions';
import { GradeResult } from '../grade-result';
import { QuizAttemptEntity } from './quiz-attempt.entity';

describe('QuizAttemptEntity', () => {
  describe('start()', () => {
    it('creates an attempt in IN_PROGRESS', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });

      expect(attempt.status).toBe(QuizAttemptStatus.IN_PROGRESS);
      expect(attempt.id).toMatch(/[0-9a-f-]{36}/);
      expect(attempt.score).toBe(0);
      expect(attempt.isPassed).toBe(false);
      expect(attempt.expiresAt).toBeNull();
    });

    it('sets expiresAt ≈ startedAt + timeLimitMins when timed', () => {
      const now = new Date('2026-06-01T10:00:00.000Z');
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: 30,
        now,
      });

      expect(attempt.expiresAt).not.toBeNull();
      expect(attempt.expiresAt!.getTime()).toBe(now.getTime() + 30 * 60_000);
    });
  });

  describe('recordAnswer()', () => {
    const start = () =>
      QuizAttemptEntity.start({ quizId: 1n, userId: 'student-1', timeLimitMins: null });

    it('adds an answer to the answers array', () => {
      const attempt = start();
      attempt.recordAnswer(10n, 100n);

      expect(attempt.answers).toHaveLength(1);
      expect(attempt.answers[0].questionId).toBe(10n);
      expect(attempt.answers[0].selectedOptionId).toBe(100n);
    });

    it('replaces an existing answer for the same question (no duplicate)', () => {
      const attempt = start();
      attempt.recordAnswer(10n, 100n);
      attempt.recordAnswer(10n, 200n);

      expect(attempt.answers).toHaveLength(1);
      expect(attempt.answers[0].selectedOptionId).toBe(200n);
    });

    it('throws QuizAttemptNotInProgressException when not in progress', () => {
      const attempt = start();
      attempt.applyGradeResult(emptyGrade());

      expect(() => attempt.recordAnswer(10n, 100n)).toThrow(
        QuizAttemptNotInProgressException,
      );
    });
  });

  describe('submit()', () => {
    it('transitions IN_PROGRESS → SUBMITTED', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });
      attempt.submit();
      expect(attempt.status).toBe(QuizAttemptStatus.SUBMITTED);
    });

    it('throws when the attempt is not IN_PROGRESS', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });
      attempt.submit();
      expect(() => attempt.submit()).toThrow(QuizAttemptNotInProgressException);
    });
  });

  describe('applyGradeResult()', () => {
    const grade = (): GradeResult => ({
      score: 80,
      isPassed: true,
      totalPoints: 1,
      earnedPoints: 1,
      answerResults: [{ questionId: 10n, isCorrect: true, earnedPoints: 1, maxPoints: 1 }],
    });

    it('sets score/isPassed/completedAt and transitions to GRADED', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });
      attempt.recordAnswer(10n, 100n);

      attempt.applyGradeResult(grade());

      expect(attempt.status).toBe(QuizAttemptStatus.GRADED);
      expect(attempt.score).toBe(80);
      expect(attempt.isPassed).toBe(true);
      expect(attempt.completedAt).toBeInstanceOf(Date);
      expect(attempt.answers[0].isCorrect).toBe(true);
    });

    it('is allowed from the SUBMITTED state', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });
      attempt.submit();
      expect(() => attempt.applyGradeResult(grade())).not.toThrow();
      expect(attempt.status).toBe(QuizAttemptStatus.GRADED);
    });

    it('rejects double-grading: throws if already GRADED', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });
      attempt.applyGradeResult(grade()); // → GRADED

      expect(() => attempt.applyGradeResult(grade())).toThrow(
        QuizAttemptNotInProgressException,
      );
    });

    it('rejects grading an ABANDONED attempt', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });
      attempt.abandon();
      expect(() => attempt.applyGradeResult(grade())).toThrow(
        QuizAttemptNotInProgressException,
      );
    });
  });

  describe('checkExpiry()', () => {
    it('returns true when now is past expiresAt', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: 30,
        now: new Date('2026-06-01T10:00:00.000Z'),
      });
      expect(attempt.checkExpiry(new Date('2026-06-01T10:31:00.000Z'))).toBe(true);
    });

    it('returns false when there is no time limit', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });
      expect(attempt.checkExpiry(new Date('2030-01-01T00:00:00.000Z'))).toBe(false);
    });
  });

  describe('abandon()', () => {
    it('sets status ABANDONED and completedAt', () => {
      const attempt = QuizAttemptEntity.start({
        quizId: 1n,
        userId: 'student-1',
        timeLimitMins: null,
      });
      attempt.abandon();

      expect(attempt.status).toBe(QuizAttemptStatus.ABANDONED);
      expect(attempt.completedAt).toBeInstanceOf(Date);
    });
  });
});

function emptyGrade(): GradeResult {
  return { score: 0, isPassed: false, totalPoints: 0, earnedPoints: 0, answerResults: [] };
}
