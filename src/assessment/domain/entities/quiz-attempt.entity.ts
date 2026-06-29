import { randomUUID } from 'node:crypto';
import { QuizAttemptStatus } from '../quiz-attempt-status';
import { GradingStatus } from '../grading-status';
import { GradeResult } from '../grade-result';
import {
  QuizAttemptExpiredException,
  QuizAttemptNotInProgressException,
} from '../exceptions/assessment.exceptions';
import { AttemptAnswerEntity } from './attempt-answer.entity';

export interface QuizAttemptProps {
  id: string;
  quizId: bigint;
  userId: string;
  status: QuizAttemptStatus;
  score: number;
  isPassed: boolean;
  startedAt: Date;
  completedAt: Date | null;
  expiresAt: Date | null;
  answers?: AttemptAnswerEntity[];
}

/**
 * Aggregate root for a student's quiz attempt. Owns AttemptAnswer child
 * entities and enforces the IN_PROGRESS → SUBMITTED → GRADED (or ABANDONED)
 * lifecycle and the time-limit invariant. References the quiz only by id; the
 * quiz structure is loaded separately and passed to the grading service.
 */
export class QuizAttemptEntity {
  readonly id: string;
  readonly quizId: bigint;
  readonly userId: string;
  status: QuizAttemptStatus;
  score: number;
  isPassed: boolean;
  readonly startedAt: Date;
  completedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly answers: AttemptAnswerEntity[];

  constructor(props: QuizAttemptProps) {
    this.id = props.id;
    this.quizId = props.quizId;
    this.userId = props.userId;
    this.status = props.status;
    this.score = props.score;
    this.isPassed = props.isPassed;
    this.startedAt = props.startedAt;
    this.completedAt = props.completedAt;
    this.expiresAt = props.expiresAt;
    this.answers = props.answers ?? [];
  }

  static start(input: {
    quizId: bigint;
    userId: string;
    timeLimitMins: number | null;
    now?: Date;
  }): QuizAttemptEntity {
    const startedAt = input.now ?? new Date();
    const expiresAt = input.timeLimitMins
      ? new Date(startedAt.getTime() + input.timeLimitMins * 60_000)
      : null;
    return new QuizAttemptEntity({
      id: randomUUID(),
      quizId: input.quizId,
      userId: input.userId,
      status: QuizAttemptStatus.IN_PROGRESS,
      score: 0,
      isPassed: false,
      startedAt,
      completedAt: null,
      expiresAt,
    });
  }

  /**
   * Record (or replace) the student's answer to a question. Only allowed while
   * the attempt is in progress.
   */
  recordAnswer(
    questionId: bigint,
    selectedOptionId?: bigint | null,
    textAnswer?: string | null,
  ): void {
    if (this.status !== QuizAttemptStatus.IN_PROGRESS) {
      throw new QuizAttemptNotInProgressException(this.id, this.status);
    }

    const existing = this.answers.find((a) => a.questionId === questionId);
    if (existing) {
      existing.selectedOptionId = selectedOptionId ?? null;
      existing.textAnswer = textAnswer ?? null;
      existing.isCorrect = null; // re-grade on submit
      return;
    }

    this.answers.push(
      new AttemptAnswerEntity({
        id: null,
        attemptId: this.id,
        questionId,
        selectedOptionId: selectedOptionId ?? null,
        textAnswer: textAnswer ?? null,
        isCorrect: null,
      }),
    );
  }

  /**
   * Close answering and move to SUBMITTED. For Phase 8 (synchronous MCQ grading)
   * this is immediately followed by applyGradeResult, but the explicit state makes
   * the IN_PROGRESS → SUBMITTED → GRADED transition real and is the seam where a
   * future SHORT_ANSWER attempt would stop and await manual grading.
   */
  submit(): void {
    if (this.status !== QuizAttemptStatus.IN_PROGRESS) {
      throw new QuizAttemptNotInProgressException(this.id, this.status);
    }
    this.status = QuizAttemptStatus.SUBMITTED;
  }

  /**
   * Apply grading results. Questions not present in the result (e.g. SHORT_ANSWER
   * graded asynchronously) keep their existing `isCorrect` value.
   * Transitions to GRADED only when `transitionToGraded` is true.
   */
  applyGradeResult(
    result: GradeResult,
    now: Date = new Date(),
    transitionToGraded = true,
  ): void {
    if (
      this.status !== QuizAttemptStatus.IN_PROGRESS &&
      this.status !== QuizAttemptStatus.SUBMITTED
    ) {
      throw new QuizAttemptNotInProgressException(this.id, this.status);
    }

    const resultByQuestion = new Map(
      result.answerResults.map((r) => [r.questionId.toString(), r]),
    );
    for (const answer of this.answers) {
      const r = resultByQuestion.get(answer.questionId.toString());
      if (r) {
        answer.isCorrect = r.isCorrect;
      }
    }

    if (transitionToGraded) {
      this.score = result.score;
      this.isPassed = result.isPassed;
      this.completedAt = now;
      this.status = QuizAttemptStatus.GRADED;
    }
  }

  hasPendingGrading(): boolean {
    return this.answers.some(
      (a) =>
        a.gradingStatus === GradingStatus.PENDING ||
        a.gradingStatus === GradingStatus.FAILED,
    );
  }

  /** True once the attempt's time window has elapsed. */
  checkExpiry(now: Date): boolean {
    return this.expiresAt != null && now > this.expiresAt;
  }

  abandon(now: Date = new Date()): void {
    this.status = QuizAttemptStatus.ABANDONED;
    this.completedAt = now;
  }

  isInProgress(): boolean {
    return this.status === QuizAttemptStatus.IN_PROGRESS;
  }
}
