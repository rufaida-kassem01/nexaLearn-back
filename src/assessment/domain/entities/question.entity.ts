import { QuestionType } from '../question-type';
import { QuizInvalidForPublishException } from '../exceptions/assessment.exceptions';
import { QuestionOptionEntity } from './question-option.entity';

export interface QuestionProps {
  id: bigint | null;
  quizId: bigint | null;
  questionText: string;
  type: QuestionType;
  points: number;
  orderIndex: number;
  options?: QuestionOptionEntity[];
}

/**
 * Child entity of QuizEntity. A question has no identity outside its quiz and is
 * only ever loaded/mutated/persisted through the Quiz aggregate root. It owns its
 * options and is responsible for the per-question structural invariants.
 */
export class QuestionEntity {
  id: bigint | null;
  quizId: bigint | null;
  readonly questionText: string;
  readonly type: QuestionType;
  readonly points: number;
  orderIndex: number;
  private readonly options: QuestionOptionEntity[];

  constructor(props: QuestionProps) {
    this.id = props.id;
    this.quizId = props.quizId;
    this.questionText = props.questionText;
    this.type = props.type;
    this.points = props.points;
    this.orderIndex = props.orderIndex;
    this.options = props.options ?? [];
  }

  getOptions(): QuestionOptionEntity[] {
    return [...this.options].sort((a, b) => a.orderIndex - b.orderIndex);
  }

  addOption(optionText: string, isCorrect: boolean, orderIndex?: number): QuestionOptionEntity {
    const nextOrder =
      orderIndex ??
      (this.options.length === 0
        ? 1
        : Math.max(...this.options.map((o) => o.orderIndex)) + 1);
    const option = new QuestionOptionEntity({
      id: null,
      questionId: this.id,
      optionText,
      isCorrect,
      orderIndex: nextOrder,
    });
    this.options.push(option);
    return option;
  }

  setOptions(options: QuestionOptionEntity[]): void {
    this.options.splice(0, this.options.length, ...options);
  }

  getCorrectOptionIds(): bigint[] {
    return this.options
      .filter((o) => o.isCorrect && o.id != null)
      .map((o) => o.id as bigint);
  }

  validate(): void {
    const correctCount = this.options.filter((o) => o.isCorrect).length;

    if (this.type === QuestionType.MULTIPLE_CHOICE) {
      if (this.options.length < 2) {
        throw new QuizInvalidForPublishException(
          `question "${this.questionText}" must have at least 2 options`,
        );
      }
      if (correctCount !== 1) {
        throw new QuizInvalidForPublishException(
          `question "${this.questionText}" must have exactly 1 correct option`,
        );
      }
      return;
    }

    if (this.type === QuestionType.TRUE_FALSE) {
      if (this.options.length !== 2) {
        throw new QuizInvalidForPublishException(
          `true/false question "${this.questionText}" must have exactly 2 options`,
        );
      }
      if (correctCount !== 1) {
        throw new QuizInvalidForPublishException(
          `true/false question "${this.questionText}" must have exactly 1 correct option`,
        );
      }
    }

    // SHORT_ANSWER has no options to validate.
  }
}
