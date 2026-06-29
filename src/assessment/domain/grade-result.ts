export interface AnswerResult {
  questionId: bigint;
  isCorrect: boolean;
  earnedPoints: number;
  maxPoints: number;
}

export interface GradeResult {
  score: number;
  isPassed: boolean;
  totalPoints: number;
  earnedPoints: number;
  answerResults: AnswerResult[];
}
