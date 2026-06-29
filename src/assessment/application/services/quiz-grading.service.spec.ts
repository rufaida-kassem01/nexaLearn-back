import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuestionEntity } from '../../domain/entities/question.entity';
import { QuestionOptionEntity } from '../../domain/entities/question-option.entity';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { AttemptAnswerEntity } from '../../domain/entities/attempt-answer.entity';
import { QuestionType } from '../../domain/question-type';
import { QuizAttemptStatus } from '../../domain/quiz-attempt-status';
import { GradingStatus } from '../../domain/grading-status';
import { gradeQuizAttempt, calculateGradeFromStoredAnswers } from './quiz-grading.service';

let optionSeq = 1n;

/** Builds a question with two options; the correct one is `correctIndex` (0/1). */
function question(
  id: bigint,
  points: number,
  correctIndex: 0 | 1,
  type: QuestionType = QuestionType.MULTIPLE_CHOICE,
): QuestionEntity {
  const options = [0, 1].map(
    (i) =>
      new QuestionOptionEntity({
        id: optionSeq++,
        questionId: id,
        optionText: type === QuestionType.TRUE_FALSE ? (i === 0 ? 'True' : 'False') : `opt-${i}`,
        isCorrect: i === correctIndex,
        orderIndex: i + 1,
      }),
  );
  return new QuestionEntity({
    id,
    quizId: 1n,
    questionText: `Q${id}`,
    type,
    points,
    orderIndex: Number(id),
    options,
  });
}

function makeQuiz(questions: QuestionEntity[], passingScore = 70): QuizEntity {
  const totalMarks = questions.reduce((s, q) => s + q.points, 0);
  return new QuizEntity({
    id: 1n,
    lessonId: 5001n,
    title: 'Quiz',
    description: null,
    passingScore,
    totalMarks,
    timeLimitMins: null,
    maxAttempts: null,
    isPublished: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    questions,
  });
}

/** Answers map questionId -> the option (by orderIndex 1/2) the student picked. */
function makeAttempt(
  quiz: QuizEntity,
  picks: Record<string, 1 | 2 | undefined>,
  textAnswers?: Record<string, string>,
): QuizAttemptEntity {
  const answers: AttemptAnswerEntity[] = [];
  for (const q of quiz.getQuestions()) {
    const pick = picks[q.id!.toString()];
    const text = textAnswers?.[q.id!.toString()];

    if (q.type === QuestionType.SHORT_ANSWER) {
      if (text === undefined) continue; // no answer recorded for SHORT_ANSWER
      answers.push(
        new AttemptAnswerEntity({
          id: null, attemptId: 'attempt-1', questionId: q.id!,
          selectedOptionId: null, textAnswer: text, isCorrect: null,
          gradingStatus: GradingStatus.PENDING,
        }),
      );
      continue;
    }

    if (pick === undefined) continue; // no answer recorded for MCQ
    const chosen = q.getOptions().find((o) => o.orderIndex === pick)!;
    answers.push(
      new AttemptAnswerEntity({
        id: null, attemptId: 'attempt-1', questionId: q.id!,
        selectedOptionId: chosen.id, textAnswer: null, isCorrect: null,
        gradingStatus: GradingStatus.COMPLETED,
      }),
    );
  }
  return new QuizAttemptEntity({
    id: 'attempt-1',
    quizId: 1n,
    userId: 'student-1',
    status: QuizAttemptStatus.IN_PROGRESS,
    score: 0,
    isPassed: false,
    startedAt: new Date(),
    completedAt: null,
    expiresAt: null,
    answers,
  });
}

describe('gradeQuizAttempt (pure)', () => {
  beforeEach(() => {
    optionSeq = 1n;
  });

  it('all correct → score 100, isPassed true (passingScore 70)', () => {
    const quiz = makeQuiz([question(1n, 1, 1), question(2n, 1, 1)]);
    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, { '1': 2, '2': 2 }));

    expect(result.score).toBe(100);
    expect(result.isPassed).toBe(true);
    expect(result.answerResults.every((r) => r.isCorrect)).toBe(true);
  });

  it('no correct answers → score 0, isPassed false', () => {
    const quiz = makeQuiz([question(1n, 1, 1), question(2n, 1, 1)]);
    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, { '1': 1, '2': 1 }));

    expect(result.score).toBe(0);
    expect(result.isPassed).toBe(false);
  });

  it('exactly at the passing score → isPassed true', () => {
    // 7 of 10 questions correct => 70%.
    const questions = Array.from({ length: 10 }, (_, i) => question(BigInt(i + 1), 1, 1));
    const quiz = makeQuiz(questions, 70);
    const picks: Record<string, 1 | 2> = {};
    questions.forEach((q, i) => (picks[q.id!.toString()] = i < 7 ? 2 : 1));

    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, picks));
    expect(result.score).toBe(70);
    expect(result.isPassed).toBe(true);
  });

  it('one point below the passing score → isPassed false', () => {
    // 6 of 10 => 60% < 70.
    const questions = Array.from({ length: 10 }, (_, i) => question(BigInt(i + 1), 1, 1));
    const quiz = makeQuiz(questions, 70);
    const picks: Record<string, 1 | 2> = {};
    questions.forEach((q, i) => (picks[q.id!.toString()] = i < 6 ? 2 : 1));

    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, picks));
    expect(result.score).toBe(60);
    expect(result.isPassed).toBe(false);
  });

  it('question with no answer recorded → isCorrect false, earnedPoints 0', () => {
    const quiz = makeQuiz([question(1n, 1, 1), question(2n, 1, 1)]);
    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, { '1': 2 })); // Q2 unanswered

    const q2 = result.answerResults.find((r) => r.questionId === 2n)!;
    expect(q2.isCorrect).toBe(false);
    expect(q2.earnedPoints).toBe(0);
    expect(result.score).toBe(50);
  });

  it('weights the score by per-question point values', () => {
    // Q1 worth 1 (wrong), Q2 worth 3 (correct) => 3/4 = 75%.
    const quiz = makeQuiz([question(1n, 1, 1), question(2n, 3, 1)]);
    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, { '1': 1, '2': 2 }));

    expect(result.totalPoints).toBe(4);
    expect(result.earnedPoints).toBe(3);
    expect(result.score).toBe(75);
  });

  it('empty quiz (no questions) → score 0, isPassed false, no division by zero', () => {
    const quiz = makeQuiz([], 70);
    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, {}));

    expect(result.score).toBe(0);
    expect(result.isPassed).toBe(false);
    expect(result.totalPoints).toBe(0);
  });

  it('passingScore 70 with exactly 70 → isPassed true (boundary equality)', () => {
    const questions = Array.from({ length: 10 }, (_, i) => question(BigInt(i + 1), 1, 1));
    const quiz = makeQuiz(questions, 70);
    const picks: Record<string, 1 | 2> = {};
    questions.forEach((q, i) => (picks[q.id!.toString()] = i < 7 ? 2 : 1));

    expect(gradeQuizAttempt(quiz, makeAttempt(quiz, picks)).isPassed).toBe(true);
  });

  it('MULTIPLE_CHOICE: selecting the wrong option → isCorrect false', () => {
    const quiz = makeQuiz([question(1n, 1, 1)]); // correct is option 2
    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, { '1': 1 }));
    expect(result.answerResults[0].isCorrect).toBe(false);
  });

  it('TRUE_FALSE: selecting the correct option → isCorrect true', () => {
    const quiz = makeQuiz([question(1n, 1, 0, QuestionType.TRUE_FALSE)]); // correct = "True" (option 1)
    const result = gradeQuizAttempt(quiz, makeAttempt(quiz, { '1': 1 }));
    expect(result.answerResults[0].isCorrect).toBe(true);
    expect(result.isPassed).toBe(true);
  });

  describe('SHORT_ANSWER', () => {
    it('gradeQuizAttempt skips SHORT_ANSWER questions', () => {
      const mcq = question(1n, 1, 1);
      const sa = new QuestionEntity({
        id: 2n, quizId: 1n, questionText: 'SA', type: QuestionType.SHORT_ANSWER,
        points: 2, orderIndex: 2, options: [],
      });
      const quiz = makeQuiz([mcq, sa]);
      // Student answered MCQ correctly and wrote a free-text answer.
      const attempt = makeAttempt(quiz, { '1': 2 }, { '2': 'my answer' });

      const result = gradeQuizAttempt(quiz, attempt);

      // Only the MCQ should appear in answerResults.
      expect(result.answerResults).toHaveLength(1);
      expect(result.answerResults[0].questionId).toBe(1n);
      expect(result.answerResults[0].isCorrect).toBe(true);
      // Score is based only on the MCQ (1/1 = 100% of graded questions).
      expect(result.totalPoints).toBe(1);
      expect(result.earnedPoints).toBe(1);
    });

    it('SHORT_ANSWER answer has PENDING gradingStatus', () => {
      const sa = new QuestionEntity({
        id: 2n, quizId: 1n, questionText: 'SA', type: QuestionType.SHORT_ANSWER,
        points: 2, orderIndex: 2, options: [],
      });
      const quiz = makeQuiz([sa]);
      const attempt = makeAttempt(quiz, {}, { '2': 'free text' });

      gradeQuizAttempt(quiz, attempt);

      const answer = attempt.answers.find((a) => a.questionId === 2n)!;
      expect(answer.gradingStatus).toBe(GradingStatus.PENDING);
    });
  });

  describe('calculateGradeFromStoredAnswers', () => {
    it('reads isCorrect from stored answers for all question types', () => {
      const mcq = question(1n, 1, 1);
      const sa = new QuestionEntity({
        id: 2n, quizId: 1n, questionText: 'SA', type: QuestionType.SHORT_ANSWER,
        points: 2, orderIndex: 2, options: [],
      });
      const quiz = makeQuiz([mcq, sa]);
      const attempt = makeAttempt(quiz, { '1': 2 }, { '2': 'free text' });
      // Simulate the stored grading result: MCQ correct, SHORT_ANSWER correct.
      const mcqAnswer = attempt.answers.find((a) => a.questionId === 1n)!;
      mcqAnswer.isCorrect = true;
      mcqAnswer.gradingStatus = GradingStatus.COMPLETED;
      const saAnswer = attempt.answers.find((a) => a.questionId === 2n)!;
      saAnswer.isCorrect = true;
      saAnswer.gradingStatus = GradingStatus.COMPLETED;

      const result = calculateGradeFromStoredAnswers(quiz, attempt);

      expect(result.answerResults).toHaveLength(2);
      expect(result.totalPoints).toBe(3);
      expect(result.earnedPoints).toBe(3);
      expect(result.score).toBe(100);
      expect(result.isPassed).toBe(true);
    });

    it('returns partial credit when some stored answers are incorrect', () => {
      const mcq = question(1n, 1, 1);
      const sa = new QuestionEntity({
        id: 2n, quizId: 1n, questionText: 'SA', type: QuestionType.SHORT_ANSWER,
        points: 2, orderIndex: 2, options: [],
      });
      const quiz = makeQuiz([mcq, sa]);
      const attempt = makeAttempt(quiz, { '1': 2 }, { '2': 'free text' });
      // MCQ correct, SHORT_ANSWER wrong.
      attempt.answers.find((a) => a.questionId === 1n)!.isCorrect = true;
      attempt.answers.find((a) => a.questionId === 2n)!.isCorrect = false;

      const result = calculateGradeFromStoredAnswers(quiz, attempt);

      expect(result.totalPoints).toBe(3);
      expect(result.earnedPoints).toBe(1);
      expect(result.score).toBe(33);
    });

    it('defaults missing stored answer to isCorrect false', () => {
      const sa = new QuestionEntity({
        id: 2n, quizId: 1n, questionText: 'SA', type: QuestionType.SHORT_ANSWER,
        points: 2, orderIndex: 2, options: [],
      });
      const quiz = makeQuiz([sa]);
      const attempt = makeAttempt(quiz, {}); // No answer recorded at all.

      const result = calculateGradeFromStoredAnswers(quiz, attempt);

      expect(result.answerResults[0].isCorrect).toBe(false);
      expect(result.earnedPoints).toBe(0);
      expect(result.score).toBe(0);
    });
  });
});
