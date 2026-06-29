import { QuestionType } from '../question-type';
import {
  QuizAlreadyPublishedException,
  QuizInvalidForPublishException,
} from '../exceptions/assessment.exceptions';
import { QuestionEntity } from './question.entity';
import { QuestionOptionEntity } from './question-option.entity';

export interface AddQuestionInput {
  questionText: string;
  type: QuestionType;
  points?: number;
  orderIndex?: number;
  options: Array<{ optionText: string; isCorrect: boolean; orderIndex?: number }>;
}

export interface QuizProps {
  id: bigint | null;
  lessonId: bigint;
  title: string;
  description: string | null;
  passingScore: number;
  totalMarks: number;
  timeLimitMins: number | null;
  maxAttempts: number | null;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
  questions?: QuestionEntity[];
}

/**
 * Aggregate root for quiz authoring. Owns Question (and transitively
 * QuestionOption) child entities, mediates every structural mutation, and
 * enforces the DRAFT→PUBLISHED lifecycle. Student attempts live in a separate
 * aggregate (QuizAttemptEntity) and are never loaded here.
 *
 * Structural mutation is allowed only while the quiz is a draft (`!isPublished`).
 */
export class QuizEntity {
  id: bigint | null;
  readonly lessonId: bigint;
  title: string;
  description: string | null;
  passingScore: number;
  totalMarks: number;
  timeLimitMins: number | null;
  maxAttempts: number | null;
  isPublished: boolean;
  readonly createdAt: Date;
  updatedAt: Date;
  private readonly questions: QuestionEntity[];

  constructor(props: QuizProps) {
    this.id = props.id;
    this.lessonId = props.lessonId;
    this.title = props.title;
    this.description = props.description;
    this.passingScore = props.passingScore;
    this.totalMarks = props.totalMarks;
    this.timeLimitMins = props.timeLimitMins;
    this.maxAttempts = props.maxAttempts;
    this.isPublished = props.isPublished;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
    this.questions = props.questions ?? [];
  }

  static create(input: {
    lessonId: bigint;
    title: string;
    description?: string | null;
    passingScore?: number;
    timeLimitMins?: number | null;
    maxAttempts?: number | null;
    now?: Date;
  }): QuizEntity {
    const now = input.now ?? new Date();
    return new QuizEntity({
      id: null,
      lessonId: input.lessonId,
      title: input.title,
      description: input.description ?? null,
      passingScore: input.passingScore ?? 70,
      totalMarks: 0,
      timeLimitMins: input.timeLimitMins ?? null,
      maxAttempts: input.maxAttempts ?? null,
      isPublished: false,
      createdAt: now,
      updatedAt: now,
      questions: [],
    });
  }

  getQuestions(): QuestionEntity[] {
    return [...this.questions].sort((a, b) => a.orderIndex - b.orderIndex);
  }

  addQuestion(input: AddQuestionInput): QuestionEntity {
    this.assertDraft();

    const orderIndex =
      input.orderIndex ??
      (this.questions.length === 0
        ? 1
        : Math.max(...this.questions.map((q) => q.orderIndex)) + 1);

    const question = new QuestionEntity({
      id: null,
      quizId: this.id,
      questionText: input.questionText,
      type: input.type,
      points: input.points ?? 1,
      orderIndex,
    });
    question.setOptions(
      input.options.map(
        (o, idx) =>
          new QuestionOptionEntity({
            id: null,
            questionId: null,
            optionText: o.optionText,
            isCorrect: o.isCorrect,
            orderIndex: o.orderIndex ?? idx + 1,
          }),
      ),
    );

    this.questions.push(question);
    this.recalculateTotalMarks();
    this.updatedAt = new Date();
    return question;
  }

  removeQuestion(questionId: bigint): void {
    this.assertDraft();
    const idx = this.questions.findIndex((q) => q.id === questionId);
    if (idx === -1) return;
    this.questions.splice(idx, 1);
    this.recalculateTotalMarks();
    this.updatedAt = new Date();
  }

  publish(now: Date = new Date()): void {
    if (this.questions.length < 1) {
      throw new QuizInvalidForPublishException('quiz must contain at least 1 question');
    }
    // Each question enforces its own type-specific option invariants.
    for (const question of this.questions) {
      question.validate();
    }
    this.isPublished = true;
    this.updatedAt = now;
  }

  unpublish(now: Date = new Date()): void {
    this.isPublished = false;
    this.updatedAt = now;
  }

  canBeAttempted(): boolean {
    return this.isPublished === true;
  }

  private recalculateTotalMarks(): void {
    this.totalMarks = this.questions.reduce((sum, q) => sum + q.points, 0);
  }

  private assertDraft(): void {
    if (this.isPublished) {
      throw new QuizAlreadyPublishedException(this.id ?? BigInt(0));
    }
  }

  static isSupportedType(type: QuestionType): boolean {
    return (
      type === QuestionType.MULTIPLE_CHOICE ||
      type === QuestionType.TRUE_FALSE ||
      type === QuestionType.SHORT_ANSWER
    );
  }
}
