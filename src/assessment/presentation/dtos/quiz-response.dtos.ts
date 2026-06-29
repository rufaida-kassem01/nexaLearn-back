import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuestionEntity } from '../../domain/entities/question.entity';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { QuestionType } from '../../domain/question-type';

/** Quiz metadata without questions. */
export interface QuizResponseDto {
  id: string;
  lessonId: string;
  title: string;
  description: string | null;
  passingScore: number;
  totalMarks: number;
  timeLimitMins: number | null;
  maxAttempts: number | null;
  isPublished: boolean;
  questionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface OptionDto {
  id: string;
  optionText: string;
  orderIndex: number;
  /** Present only in the instructor (authoring) view. */
  isCorrect?: boolean;
}

export interface QuestionDto {
  id: string;
  questionText: string;
  type: QuestionType;
  points: number;
  orderIndex: number;
  options: OptionDto[];
}

export interface QuizWithQuestionsDto extends QuizResponseDto {
  questions: QuestionDto[];
}

export interface AttemptStartedDto {
  attemptId: string;
  quizId: string;
  status: string;
  startedAt: string;
  expiresAt: string | null;
  questions: QuestionDto[];
}

export interface AttemptAnswerResultDto {
  questionId: string;
  selectedOptionId: string | null;
  textAnswer: string | null;
  isCorrect: boolean | null;
  gradingStatus: string;
  /** Correct option ids — revealed only once the attempt is GRADED. */
  correctOptionIds: string[];
  points: number;
}

export interface AttemptResultDto {
  attemptId: string;
  quizId: string;
  status: string;
  score: number;
  isPassed: boolean;
  passingScore: number;
  startedAt: string;
  completedAt: string | null;
  answers: AttemptAnswerResultDto[];
}

export interface AttemptSummaryDto {
  attemptId: string;
  quizId: string;
  status: string;
  score: number;
  isPassed: boolean;
  startedAt: string;
  completedAt: string | null;
}

export function toQuizResponse(quiz: QuizEntity): QuizResponseDto {
  return {
    id: quiz.id!.toString(),
    lessonId: quiz.lessonId.toString(),
    title: quiz.title,
    description: quiz.description,
    passingScore: quiz.passingScore,
    totalMarks: quiz.totalMarks,
    timeLimitMins: quiz.timeLimitMins,
    maxAttempts: quiz.maxAttempts,
    isPublished: quiz.isPublished,
    questionCount: quiz.getQuestions().length,
    createdAt: quiz.createdAt.toISOString(),
    updatedAt: quiz.updatedAt.toISOString(),
  };
}

function toQuestion(question: QuestionEntity, includeCorrect: boolean): QuestionDto {
  return {
    id: question.id!.toString(),
    questionText: question.questionText,
    type: question.type,
    points: question.points,
    orderIndex: question.orderIndex,
    options: question.getOptions().map((o) => ({
      id: o.id!.toString(),
      optionText: o.optionText,
      orderIndex: o.orderIndex,
      ...(includeCorrect ? { isCorrect: o.isCorrect } : {}),
    })),
  };
}

/** Instructor view — full structure including the `isCorrect` answer key. */
export function toQuizWithQuestions(quiz: QuizEntity): QuizWithQuestionsDto {
  return {
    ...toQuizResponse(quiz),
    questions: quiz.getQuestions().map((q) => toQuestion(q, true)),
  };
}

/** Student view — questions and options WITHOUT the `isCorrect` answer key. */
export function toQuizForStudent(quiz: QuizEntity): QuizWithQuestionsDto {
  return {
    ...toQuizResponse(quiz),
    questions: quiz.getQuestions().map((q) => toQuestion(q, false)),
  };
}

export function toAttemptStarted(
  attempt: QuizAttemptEntity,
  quiz: QuizEntity,
): AttemptStartedDto {
  return {
    attemptId: attempt.id,
    quizId: attempt.quizId.toString(),
    status: attempt.status,
    startedAt: attempt.startedAt.toISOString(),
    expiresAt: attempt.expiresAt ? attempt.expiresAt.toISOString() : null,
    questions: quiz.getQuestions().map((q) => toQuestion(q, false)),
  };
}

/**
 * Full attempt result. Correct answers are revealed only once GRADED — for an
 * in-progress/submitted attempt `correctOptionIds` is returned empty.
 */
export function toAttemptResult(
  attempt: QuizAttemptEntity,
  quiz: QuizEntity,
): AttemptResultDto {
  const graded = attempt.status === 'GRADED';
  const questionById = new Map(quiz.getQuestions().map((q) => [q.id!.toString(), q]));

  return {
    attemptId: attempt.id,
    quizId: attempt.quizId.toString(),
    status: attempt.status,
    score: attempt.score,
    isPassed: attempt.isPassed,
    passingScore: quiz.passingScore,
    startedAt: attempt.startedAt.toISOString(),
    completedAt: attempt.completedAt ? attempt.completedAt.toISOString() : null,
    answers: attempt.answers.map((a) => {
      const question = questionById.get(a.questionId.toString());
      return {
        questionId: a.questionId.toString(),
        selectedOptionId: a.selectedOptionId ? a.selectedOptionId.toString() : null,
        textAnswer: a.textAnswer,
        isCorrect: a.isCorrect,
        gradingStatus: a.gradingStatus,
        correctOptionIds:
          graded && question
            ? question.getCorrectOptionIds().map((id) => id.toString())
            : [],
        points: question ? question.points : 0,
      };
    }),
  };
}

export function toAttemptSummary(attempt: QuizAttemptEntity): AttemptSummaryDto {
  return {
    attemptId: attempt.id,
    quizId: attempt.quizId.toString(),
    status: attempt.status,
    score: attempt.score,
    isPassed: attempt.isPassed,
    startedAt: attempt.startedAt.toISOString(),
    completedAt: attempt.completedAt ? attempt.completedAt.toISOString() : null,
  };
}
