import { randomUUID } from 'node:crypto';

/**
 * Assessment domain events. Mirrors the BaseEvent shape used across the codebase
 * (reviews/progress): a stable `id`, `occurredAt`, an `eventName`, and a typed
 * `props` payload. Published to the transactional outbox by the use-cases.
 */
abstract class BaseAssessmentEvent {
  id: string;
  occurredAt: Date;
  abstract eventName: string;
  entityId?: string;

  protected constructor(entityId?: string) {
    this.id = randomUUID();
    this.occurredAt = new Date();
    this.entityId = entityId;
  }
}

export class QuizPublishedEvent extends BaseAssessmentEvent {
  eventName = 'assessment.quiz.published';

  constructor(
    public readonly props: {
      quizId: string;
      lessonId: string;
      courseId: string;
    },
  ) {
    super(props.quizId);
  }
}

export class QuizAttemptStartedEvent extends BaseAssessmentEvent {
  eventName = 'assessment.quiz.attempt_started';

  constructor(
    public readonly props: {
      attemptId: string;
      quizId: string;
      lessonId: string;
      courseId: string;
      userId: string;
      expiresAt: string | null;
    },
  ) {
    super(props.attemptId);
  }
}

export class QuizAttemptPassedEvent extends BaseAssessmentEvent {
  eventName = 'assessment.quiz.attempt_passed';

  constructor(
    public readonly props: {
      attemptId: string;
      quizId: string;
      lessonId: string;
      courseId: string;
      userId: string;
      score: number;
    },
  ) {
    super(props.attemptId);
  }
}

export class QuizAttemptFailedEvent extends BaseAssessmentEvent {
  eventName = 'assessment.quiz.attempt_failed';

  constructor(
    public readonly props: {
      attemptId: string;
      quizId: string;
      userId: string;
      score: number;
      passingScore: number;
      attemptsRemaining: number | null;
    },
  ) {
    super(props.attemptId);
  }
}

/**
 * Emitted (inside the submit transaction) for each SHORT_ANSWER answer that
 * needs asynchronous LLM grading. The transactional outbox delivers it durably
 * to the AI pipeline — replacing the previous fire-and-forget HTTP call, which
 * lost the request if the pipeline was unavailable.
 */
export class ShortAnswerGradeRequestedEvent extends BaseAssessmentEvent {
  eventName = 'assessment.shortanswer.grade_requested';

  constructor(
    public readonly props: {
      answerId: string;
      questionId: string;
      questionText: string;
      textAnswer: string;
    },
  ) {
    super(props.answerId);
  }
}

export type AssessmentDomainEvent =
  | QuizPublishedEvent
  | QuizAttemptStartedEvent
  | QuizAttemptPassedEvent
  | QuizAttemptFailedEvent
  | ShortAnswerGradeRequestedEvent;
