import { GradingStatus } from '../grading-status';

export interface AttemptAnswerProps {
  id: string | null;
  attemptId: string | null;
  questionId: bigint;
  selectedOptionId: bigint | null;
  textAnswer: string | null;
  isCorrect: boolean | null;
  gradingStatus?: GradingStatus;
}

export class AttemptAnswerEntity {
  id: string | null;
  attemptId: string | null;
  readonly questionId: bigint;
  selectedOptionId: bigint | null;
  textAnswer: string | null;
  isCorrect: boolean | null;
  gradingStatus: GradingStatus;

  constructor(props: AttemptAnswerProps) {
    this.id = props.id;
    this.attemptId = props.attemptId;
    this.questionId = props.questionId;
    this.selectedOptionId = props.selectedOptionId;
    this.textAnswer = props.textAnswer;
    this.isCorrect = props.isCorrect;
    this.gradingStatus = props.gradingStatus ?? GradingStatus.COMPLETED;
  }
}
