import { AttemptAnswerEntity, AttemptAnswerProps } from '../../domain/entities/attempt-answer.entity';
import { GradingStatus } from '../../domain/grading-status';

export interface GradeCallbackInput {
  answerId: string;
  isCorrect: boolean;
  feedback?: string;
}

export interface GradeCallbackOutput {
  isCorrect: boolean;
  gradingStatus: GradingStatus.COMPLETED;
}

/**
 * Maps the pipeline's grading callback payload to domain updates for an
 * AttemptAnswerEntity. Pure function — no DB calls, no side effects.
 */
export function mapGradeCallbackToDomain(input: GradeCallbackInput): GradeCallbackOutput {
  return {
    isCorrect: input.isCorrect,
    gradingStatus: GradingStatus.COMPLETED,
  };
}

/**
 * Applies the callback result to an existing AttemptAnswerEntity in-memory.
 * Pure mutation — no DB calls.
 */
export function applyGradeCallbackToAnswer(
  answer: AttemptAnswerEntity,
  input: GradeCallbackInput,
): void {
  answer.isCorrect = input.isCorrect;
  answer.gradingStatus = GradingStatus.COMPLETED;
}
