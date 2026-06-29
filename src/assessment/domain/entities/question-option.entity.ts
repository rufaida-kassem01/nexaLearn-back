export interface QuestionOptionProps {
  id: bigint | null;
  questionId: bigint | null;
  optionText: string;
  isCorrect: boolean;
  orderIndex: number;
}

/**
 * Child value-container of QuestionEntity. Has no behaviour of its own and no
 * identity outside its question — it is created, validated, and persisted only
 * through the Quiz aggregate root.
 */
export class QuestionOptionEntity {
  id: bigint | null;
  questionId: bigint | null;
  readonly optionText: string;
  readonly isCorrect: boolean;
  readonly orderIndex: number;

  constructor(props: QuestionOptionProps) {
    this.id = props.id;
    this.questionId = props.questionId;
    this.optionText = props.optionText;
    this.isCorrect = props.isCorrect;
    this.orderIndex = props.orderIndex;
  }
}
