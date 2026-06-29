import { QuestionType } from '../question-type';
import {
  QuizAlreadyPublishedException,
  QuizInvalidForPublishException,
} from '../exceptions/assessment.exceptions';
import { QuizEntity } from './quiz.entity';

const mcq = (
  overrides: Partial<{
    questionText: string;
    points: number;
    orderIndex: number;
    options: Array<{ optionText: string; isCorrect: boolean }>;
  }> = {},
) => ({
  questionText: overrides.questionText ?? 'What is 2+2?',
  type: QuestionType.MULTIPLE_CHOICE,
  points: overrides.points ?? 1,
  orderIndex: overrides.orderIndex,
  options: overrides.options ?? [
    { optionText: '3', isCorrect: false },
    { optionText: '4', isCorrect: true },
  ],
});

const makeQuiz = () =>
  QuizEntity.create({ lessonId: 5001n, title: 'Quiz A', passingScore: 70 });

describe('QuizEntity', () => {
  describe('addQuestion()', () => {
    it('adds the question to the array and increments totalMarks', () => {
      const quiz = makeQuiz();

      quiz.addQuestion(mcq({ points: 5 }));
      expect(quiz.getQuestions()).toHaveLength(1);
      expect(quiz.totalMarks).toBe(5);

      quiz.addQuestion(mcq({ points: 3 }));
      expect(quiz.getQuestions()).toHaveLength(2);
      expect(quiz.totalMarks).toBe(8);
    });

    it('throws QuizAlreadyPublishedException when the quiz is published', () => {
      const quiz = makeQuiz();
      quiz.addQuestion(mcq());
      quiz.publish();

      expect(() => quiz.addQuestion(mcq())).toThrow(QuizAlreadyPublishedException);
    });
  });

  describe('publish()', () => {
    it('publishes a quiz with a valid MCQ question (1 correct option)', () => {
      const quiz = makeQuiz();
      quiz.addQuestion(mcq());

      quiz.publish();

      expect(quiz.isPublished).toBe(true);
      expect(quiz.canBeAttempted()).toBe(true);
    });

    it('throws when there are no questions', () => {
      const quiz = makeQuiz();
      expect(() => quiz.publish()).toThrow(QuizInvalidForPublishException);
    });

    it('throws when an MCQ question has no correct option', () => {
      const quiz = makeQuiz();
      quiz.addQuestion(
        mcq({
          options: [
            { optionText: 'A', isCorrect: false },
            { optionText: 'B', isCorrect: false },
          ],
        }),
      );
      expect(() => quiz.publish()).toThrow(QuizInvalidForPublishException);
    });

    it('throws when an MCQ question has two correct options', () => {
      const quiz = makeQuiz();
      quiz.addQuestion(
        mcq({
          options: [
            { optionText: 'A', isCorrect: true },
            { optionText: 'B', isCorrect: true },
          ],
        }),
      );
      expect(() => quiz.publish()).toThrow(QuizInvalidForPublishException);
    });

    it('throws when a TRUE_FALSE question has only one option', () => {
      const quiz = makeQuiz();
      quiz.addQuestion({
        questionText: 'The sky is blue.',
        type: QuestionType.TRUE_FALSE,
        points: 1,
        options: [{ optionText: 'True', isCorrect: true }],
      });
      expect(() => quiz.publish()).toThrow(QuizInvalidForPublishException);
    });
  });

  describe('removeQuestion()', () => {
    it('removes the question and recalculates totalMarks', () => {
      const quiz = makeQuiz();
      const q1 = quiz.addQuestion(mcq({ points: 5 }));
      quiz.addQuestion(mcq({ points: 3 }));
      expect(quiz.totalMarks).toBe(8);

      // Simulate persistence assigning an id so removeQuestion can match it.
      q1.id = 11n;
      quiz.removeQuestion(11n);

      expect(quiz.getQuestions()).toHaveLength(1);
      expect(quiz.totalMarks).toBe(3);
    });
  });

  describe('getQuestions()', () => {
    it('returns questions sorted by orderIndex', () => {
      const quiz = makeQuiz();
      quiz.addQuestion(mcq({ questionText: 'third', orderIndex: 3 }));
      quiz.addQuestion(mcq({ questionText: 'first', orderIndex: 1 }));
      quiz.addQuestion(mcq({ questionText: 'second', orderIndex: 2 }));

      expect(quiz.getQuestions().map((q) => q.questionText)).toEqual([
        'first',
        'second',
        'third',
      ]);
    });
  });
});
