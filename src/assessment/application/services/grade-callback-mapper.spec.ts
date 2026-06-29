import { AttemptAnswerEntity } from '../../domain/entities/attempt-answer.entity';
import { GradingStatus } from '../../domain/grading-status';
import { mapGradeCallbackToDomain, applyGradeCallbackToAnswer, GradeCallbackInput } from './grade-callback-mapper';

describe('GradeCallbackMapper', () => {
  describe('mapGradeCallbackToDomain (pure)', () => {
    it('maps isCorrect=true → isCorrect: true, status COMPLETED', () => {
      const result = mapGradeCallbackToDomain({ answerId: 'a1', isCorrect: true });

      expect(result.isCorrect).toBe(true);
      expect(result.gradingStatus).toBe(GradingStatus.COMPLETED);
    });

    it('maps isCorrect=false → isCorrect: false, status COMPLETED', () => {
      const result = mapGradeCallbackToDomain({ answerId: 'a1', isCorrect: false });

      expect(result.isCorrect).toBe(false);
      expect(result.gradingStatus).toBe(GradingStatus.COMPLETED);
    });

    it('ignores feedback field in the output (no domain field for feedback)', () => {
      const result = mapGradeCallbackToDomain({ answerId: 'a1', isCorrect: true, feedback: 'good job' });

      expect(result.isCorrect).toBe(true);
      expect(result.gradingStatus).toBe(GradingStatus.COMPLETED);
      // The output type has no feedback property — ensure it's not leaked
      expect(Object.keys(result)).toEqual(['isCorrect', 'gradingStatus']);
    });

    it('works with undefined feedback', () => {
      const result = mapGradeCallbackToDomain({ answerId: 'a1', isCorrect: false });

      expect(result.isCorrect).toBe(false);
    });

    it('answerId is accepted but not reflected in domain output', () => {
      const result = mapGradeCallbackToDomain({ answerId: 'some-uuid-here', isCorrect: true });
      expect(result.isCorrect).toBe(true);
    });
  });

  describe('applyGradeCallbackToAnswer (in-memory mutation)', () => {
    function makeAnswer(overrides: Partial<AttemptAnswerEntity> = {}): AttemptAnswerEntity {
      return new AttemptAnswerEntity({
        id: overrides.id ?? null,
        attemptId: overrides.attemptId ?? null,
        questionId: overrides.questionId ?? 1n,
        selectedOptionId: overrides.selectedOptionId ?? null,
        textAnswer: overrides.textAnswer ?? null,
        isCorrect: overrides.isCorrect ?? null,
        gradingStatus: overrides.gradingStatus as GradingStatus | undefined ?? GradingStatus.PENDING,
      });
    }

    it('sets isCorrect true and marks COMPLETED when answer was correct', () => {
      const answer = makeAnswer();
      applyGradeCallbackToAnswer(answer, { answerId: 'a1', isCorrect: true });

      expect(answer.isCorrect).toBe(true);
      expect(answer.gradingStatus).toBe(GradingStatus.COMPLETED);
    });

    it('sets isCorrect false and marks COMPLETED when answer was wrong', () => {
      const answer = makeAnswer();
      applyGradeCallbackToAnswer(answer, { answerId: 'a1', isCorrect: false });

      expect(answer.isCorrect).toBe(false);
      expect(answer.gradingStatus).toBe(GradingStatus.COMPLETED);
    });

    it('does not mutate other fields on the answer entity', () => {
      const answer = makeAnswer({
        id: 'ans-1',
        attemptId: 'att-1',
        questionId: 42n,
        selectedOptionId: 100n,
        textAnswer: 'my answer',
      });
      applyGradeCallbackToAnswer(answer, { answerId: 'ans-1', isCorrect: true });

      expect(answer.id).toBe('ans-1');
      expect(answer.attemptId).toBe('att-1');
      expect(answer.questionId).toBe(42n);
      expect(answer.selectedOptionId).toBe(100n);
      expect(answer.textAnswer).toBe('my answer');
    });

    it('can be called multiple times (idempotent)', () => {
      const answer = makeAnswer();
      applyGradeCallbackToAnswer(answer, { answerId: 'a1', isCorrect: true });
      applyGradeCallbackToAnswer(answer, { answerId: 'a1', isCorrect: true });

      expect(answer.isCorrect).toBe(true);
      expect(answer.gradingStatus).toBe(GradingStatus.COMPLETED);
    });

    it('overwrites previous isCorrect value on re-mapping', () => {
      const answer = makeAnswer({ isCorrect: true });
      applyGradeCallbackToAnswer(answer, { answerId: 'a1', isCorrect: false });

      expect(answer.isCorrect).toBe(false);
    });
  });
});
