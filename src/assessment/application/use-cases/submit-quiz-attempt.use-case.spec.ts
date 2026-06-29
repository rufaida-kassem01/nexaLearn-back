import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuestionEntity } from '../../domain/entities/question.entity';
import { QuestionOptionEntity } from '../../domain/entities/question-option.entity';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { QuestionType } from '../../domain/question-type';
import { QuizAttemptStatus } from '../../domain/quiz-attempt-status';
import {
  QuizAttemptExpiredException,
  QuizAttemptNotInProgressException,
  QuizAttemptNotOwnedException,
} from '../../domain/exceptions/assessment.exceptions';
import { QuizGradingService } from '../services/quiz-grading.service';
import { AttemptFinalizerService } from '../services/attempt-finalizer.service';
import { SubmitQuizAttemptUseCase } from './submit-quiz-attempt.use-case';

const STUDENT = 'student-1';
const CORRECT_OPTION = 100n;
const WRONG_OPTION = 101n;
const TX = { __tx: true };

const GRADE_REQUESTED = 'assessment.shortanswer.grade_requested';

function makeQuiz(): QuizEntity {
  const options = [
    new QuestionOptionEntity({ id: CORRECT_OPTION, questionId: 10n, optionText: 'A', isCorrect: true, orderIndex: 1 }),
    new QuestionOptionEntity({ id: WRONG_OPTION, questionId: 10n, optionText: 'B', isCorrect: false, orderIndex: 2 }),
  ];
  const question = new QuestionEntity({
    id: 10n, quizId: 1n, questionText: 'Q', type: QuestionType.MULTIPLE_CHOICE,
    points: 1, orderIndex: 1, options,
  });
  return new QuizEntity({
    id: 1n, lessonId: 5001n, title: 'Quiz', description: null, passingScore: 70,
    totalMarks: 1, timeLimitMins: null, maxAttempts: null, isPublished: true,
    createdAt: new Date(), updatedAt: new Date(), questions: [question],
  });
}

function makeAttempt(overrides: Partial<{
  userId: string; status: QuizAttemptStatus; expiresAt: Date | null;
}> = {}): QuizAttemptEntity {
  return new QuizAttemptEntity({
    id: 'attempt-1',
    quizId: 1n,
    userId: overrides.userId ?? STUDENT,
    status: overrides.status ?? QuizAttemptStatus.IN_PROGRESS,
    score: 0,
    isPassed: false,
    startedAt: new Date(),
    completedAt: null,
    expiresAt: overrides.expiresAt ?? null,
    answers: [],
  });
}

describe('SubmitQuizAttemptUseCase', () => {
  let quizzes: any;
  let attempts: any;
  let outbox: { publish: jest.Mock };
  let lessonCourse: { resolveCourseId: jest.Mock };
  let prisma: { $transaction: jest.Mock };
  let useCase: SubmitQuizAttemptUseCase;

  /** Grade-request events published to the outbox during finalize(). */
  function gradeRequests(): Array<{ eventName: string; props: any }> {
    return outbox.publish.mock.calls
      .map((c) => c[1])
      .filter((e) => e?.eventName === GRADE_REQUESTED);
  }

  /** The attempt-passed/failed event, if any. */
  function gradedEvent(): { eventName: string; props: any } | undefined {
    return outbox.publish.mock.calls
      .map((c) => c[1])
      .find((e) => e?.eventName?.startsWith('assessment.quiz.attempt_'));
  }

  function build(attempt: QuizAttemptEntity) {
    buildWithQuiz(makeQuiz(), attempt);
  }

  /** Builds the use case with a custom quiz. */
  function buildWithQuiz(quiz: QuizEntity, attempt: QuizAttemptEntity) {
    quizzes = { findById: jest.fn().mockResolvedValue(quiz) };
    attempts = {
      findById: jest.fn().mockResolvedValue(attempt),
      // `save` reloads in production; the mock returns the same entity so the
      // answer→questionId mapping in finalize() still resolves.
      save: jest.fn(async (a: QuizAttemptEntity) => a),
      countAttemptsByUserAndQuiz: jest.fn().mockResolvedValue(0),
    };
    outbox = { publish: jest.fn().mockResolvedValue(undefined) };
    lessonCourse = { resolveCourseId: jest.fn().mockResolvedValue(101n) };
    prisma = { $transaction: jest.fn((cb: any) => cb(TX)) };

    const finalizer = new AttemptFinalizerService(
      attempts,
      new QuizGradingService(),
      lessonCourse as any,
      outbox as any,
      prisma as any,
    );
    useCase = new SubmitQuizAttemptUseCase(quizzes, attempts, finalizer);
  }

  it('all correct → isPassed true and QuizAttemptPassedEvent published', async () => {
    build(makeAttempt());

    const result = await useCase.execute({
      attemptId: 'attempt-1',
      userId: STUDENT,
      answers: [{ questionId: '10', selectedOptionId: CORRECT_OPTION.toString() }],
    });

    expect(result.score).toBe(100);
    expect(result.isPassed).toBe(true);
    expect(gradedEvent()?.eventName).toBe('assessment.quiz.attempt_passed');
  });

  it('below passing score → isPassed false and QuizAttemptFailedEvent published', async () => {
    build(makeAttempt());

    const result = await useCase.execute({
      attemptId: 'attempt-1',
      userId: STUDENT,
      answers: [{ questionId: '10', selectedOptionId: WRONG_OPTION.toString() }],
    });

    expect(result.isPassed).toBe(false);
    const event = gradedEvent();
    expect(event?.eventName).toBe('assessment.quiz.attempt_failed');
    expect(event?.props.passingScore).toBe(70);
  });

  it('expired attempt (past the grace window) → QuizAttemptExpiredException', async () => {
    build(makeAttempt({ expiresAt: new Date(Date.now() - 60_000) }));

    await expect(
      useCase.execute({ attemptId: 'attempt-1', userId: STUDENT, answers: [] }),
    ).rejects.toBeInstanceOf(QuizAttemptExpiredException);
    expect(outbox.publish).not.toHaveBeenCalled();
  });

  it('wrong owner → QuizAttemptNotOwnedException (maps to HTTP 403)', async () => {
    build(makeAttempt({ userId: 'someone-else' }));

    await expect(
      useCase.execute({ attemptId: 'attempt-1', userId: STUDENT, answers: [] }),
    ).rejects.toBeInstanceOf(QuizAttemptNotOwnedException);
    expect(outbox.publish).not.toHaveBeenCalled();
  });

  it('attempt not IN_PROGRESS → QuizAttemptNotInProgressException', async () => {
    build(makeAttempt({ status: QuizAttemptStatus.GRADED }));

    await expect(
      useCase.execute({ attemptId: 'attempt-1', userId: STUDENT, answers: [] }),
    ).rejects.toBeInstanceOf(QuizAttemptNotInProgressException);
  });

  it('grades + publishes inside a single prisma.$transaction', async () => {
    build(makeAttempt());

    await useCase.execute({
      attemptId: 'attempt-1',
      userId: STUDENT,
      answers: [{ questionId: '10', selectedOptionId: CORRECT_OPTION.toString() }],
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    // Both the save and the outbox publish receive the SAME tx handle.
    expect(attempts.save.mock.calls[0][1]).toBe(TX);
    expect(outbox.publish.mock.calls[0][0]).toBe(TX);
  });

  // ── Grading splitter: MCQ/TF locally, SHORT_ANSWER → outbox ───────────

  describe('grading splitter', () => {
    const Q_MCQ_ID = 10n;
    const Q_SA_ID = 20n;
    const MCQ_CORRECT = 100n;
    const MCQ_WRONG = 101n;

    /** Builds a quiz with 1 MCQ + 1 SHORT_ANSWER question. */
    function makeMixedQuiz(): QuizEntity {
      const mcqOptions = [
        new QuestionOptionEntity({ id: MCQ_CORRECT, questionId: Q_MCQ_ID, optionText: 'A', isCorrect: true, orderIndex: 1 }),
        new QuestionOptionEntity({ id: MCQ_WRONG, questionId: Q_MCQ_ID, optionText: 'B', isCorrect: false, orderIndex: 2 }),
      ];
      const mcq = new QuestionEntity({
        id: Q_MCQ_ID, quizId: 1n, questionText: 'MCQ', type: QuestionType.MULTIPLE_CHOICE,
        points: 1, orderIndex: 1, options: mcqOptions,
      });
      const sa = new QuestionEntity({
        id: Q_SA_ID, quizId: 1n, questionText: 'SA Q', type: QuestionType.SHORT_ANSWER,
        points: 2, orderIndex: 2, options: [],
      });
      return new QuizEntity({
        id: 1n, lessonId: 5001n, title: 'Quiz', description: null, passingScore: 70,
        totalMarks: 3, timeLimitMins: null, maxAttempts: null, isPublished: true,
        createdAt: new Date(), updatedAt: new Date(), questions: [mcq, sa],
      });
    }

    /** Builds a quiz with 2 SHORT_ANSWER questions. */
    function makeAllShortAnswerQuiz(): QuizEntity {
      const sa1 = new QuestionEntity({
        id: Q_SA_ID, quizId: 1n, questionText: 'SA1', type: QuestionType.SHORT_ANSWER,
        points: 2, orderIndex: 1, options: [],
      });
      const sa2 = new QuestionEntity({
        id: 21n, quizId: 1n, questionText: 'SA2', type: QuestionType.SHORT_ANSWER,
        points: 3, orderIndex: 2, options: [],
      });
      return new QuizEntity({
        id: 1n, lessonId: 5001n, title: 'Quiz', description: null, passingScore: 70,
        totalMarks: 5, timeLimitMins: null, maxAttempts: null, isPublished: true,
        createdAt: new Date(), updatedAt: new Date(), questions: [sa1, sa2],
      });
    }

    /** Builds a quiz with only TRUE_FALSE questions. */
    function makeTrueFalseQuiz(): QuizEntity {
      const tfOptions = [
        new QuestionOptionEntity({ id: 200n, questionId: 30n, optionText: 'True', isCorrect: true, orderIndex: 1 }),
        new QuestionOptionEntity({ id: 201n, questionId: 30n, optionText: 'False', isCorrect: false, orderIndex: 2 }),
      ];
      const tf = new QuestionEntity({
        id: 30n, quizId: 1n, questionText: 'TF Q', type: QuestionType.TRUE_FALSE,
        points: 1, orderIndex: 1, options: tfOptions,
      });
      return new QuizEntity({
        id: 1n, lessonId: 5001n, title: 'Quiz', description: null, passingScore: 70,
        totalMarks: 1, timeLimitMins: null, maxAttempts: null, isPublished: true,
        createdAt: new Date(), updatedAt: new Date(), questions: [tf],
      });
    }

    // ── MCQ / TRUE_FALSE — local grading only, no grade-request events ────

    it('MCQ only: grades locally, no grade-request dispatched', async () => {
      build(makeAttempt());

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [{ questionId: '10', selectedOptionId: CORRECT_OPTION.toString() }],
      });

      expect(gradeRequests()).toHaveLength(0);
    });

    it('TRUE_FALSE only: grades locally, no grade-request dispatched', async () => {
      buildWithQuiz(makeTrueFalseQuiz(), makeAttempt());

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [{ questionId: '30', selectedOptionId: '200' }],
      });

      expect(gradeRequests()).toHaveLength(0);
    });

    it('MCQ answered incorrectly: still graded locally, no grade-request dispatched', async () => {
      build(makeAttempt());

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [{ questionId: '10', selectedOptionId: WRONG_OPTION.toString() }],
      });

      expect(gradeRequests()).toHaveLength(0);
    });

    // ── SHORT_ANSWER → outbox grade-request events ────────────────────────

    it('SHORT_ANSWER only: grade-request dispatched per answer, status PENDING', async () => {
      const attempt = makeAttempt();
      buildWithQuiz(makeAllShortAnswerQuiz(), attempt);

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [
          { questionId: '20', textAnswer: 'my answer' },
          { questionId: '21', textAnswer: 'another answer' },
        ],
      });

      const reqs = gradeRequests();
      expect(reqs).toHaveLength(2);
      expect(reqs.map((r) => r.props)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ questionId: '20', questionText: 'SA1', textAnswer: 'my answer' }),
          expect.objectContaining({ questionId: '21', questionText: 'SA2', textAnswer: 'another answer' }),
        ]),
      );

      // No MCQ to grade locally, attempt stays SUBMITTED (pending pipeline).
      expect(attempt.status).toBe(QuizAttemptStatus.SUBMITTED);
      expect(attempt.hasPendingGrading()).toBe(true);
      expect(attempt.score).toBe(0);
      // Not graded yet, so no passed/failed event.
      expect(gradedEvent()).toBeUndefined();
    });

    // ── Mixed — MCQ locally + SHORT_ANSWER to outbox ──────────────────────

    it('mixed MCQ + SHORT_ANSWER: MCQ graded locally, SHORT_ANSWER dispatched', async () => {
      const attempt = makeAttempt();
      buildWithQuiz(makeMixedQuiz(), attempt);

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [
          { questionId: '10', selectedOptionId: MCQ_CORRECT.toString() },
          { questionId: '20', textAnswer: 'free text' },
        ],
      });

      // MCQ graded locally, but attempt.score NOT applied yet (SA pending).
      expect(attempt.score).toBe(0);
      expect(attempt.isPassed).toBe(false);
      expect(attempt.status).toBe(QuizAttemptStatus.SUBMITTED);
      expect(attempt.hasPendingGrading()).toBe(true);

      const reqs = gradeRequests();
      expect(reqs).toHaveLength(1);
      expect(reqs[0].props).toEqual(
        expect.objectContaining({ questionId: '20', textAnswer: 'free text' }),
      );
    });

    it('mixed MCQ + SHORT_ANSWER: MCQ wrong, still one grade-request', async () => {
      const attempt = makeAttempt();
      buildWithQuiz(makeMixedQuiz(), attempt);

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [
          { questionId: '10', selectedOptionId: MCQ_WRONG.toString() },
          { questionId: '20', textAnswer: 'wrong answer to SA' },
        ],
      });

      expect(attempt.score).toBe(0);
      expect(attempt.isPassed).toBe(false);
      expect(attempt.hasPendingGrading()).toBe(true);
      expect(gradeRequests()).toHaveLength(1);
    });

    it('mixed: MCQ without an answer recorded still graded as 0, SA dispatched', async () => {
      const attempt = makeAttempt();
      buildWithQuiz(makeMixedQuiz(), attempt);

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [
          // No MCQ answer recorded
          { questionId: '20', textAnswer: 'only SA answered' },
        ],
      });

      expect(attempt.score).toBe(0);
      expect(attempt.hasPendingGrading()).toBe(true);
      expect(gradeRequests()).toHaveLength(1);
    });

    // ── Grade-request payload correctness ─────────────────────────────────

    it('grade-request carries the question + answer text', async () => {
      const attempt = makeAttempt();
      buildWithQuiz(makeAllShortAnswerQuiz(), attempt);

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [{ questionId: '20', textAnswer: 'hello' }],
      });

      expect(gradeRequests()[0].props).toEqual(
        expect.objectContaining({
          questionId: '20',
          questionText: 'SA1',
          textAnswer: 'hello',
        }),
      );
    });

    it('multiple SHORT_ANSWER each produce a separate grade-request', async () => {
      const attempt = makeAttempt();
      buildWithQuiz(makeAllShortAnswerQuiz(), attempt);

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [
          { questionId: '20', textAnswer: 'ans1' },
          { questionId: '21', textAnswer: 'ans2' },
        ],
      });

      const reqs = gradeRequests();
      expect(reqs).toHaveLength(2);
      expect(reqs.map((r) => r.props.questionId).sort()).toEqual(['20', '21']);
    });

    it('empty textAnswer still triggers a grade-request', async () => {
      const attempt = makeAttempt();
      buildWithQuiz(makeMixedQuiz(), attempt);

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [
          { questionId: '10', selectedOptionId: MCQ_CORRECT.toString() },
          { questionId: '20', textAnswer: '' },
        ],
      });

      const reqs = gradeRequests();
      expect(reqs).toHaveLength(1);
      expect(attempt.hasPendingGrading()).toBe(true);
      expect(reqs[0].props.textAnswer).toBe('');
    });

    // ── Edge cases: missing/no answers ────────────────────────────────────

    it('SA question with no answer (not in input) does NOT dispatch a grade-request', async () => {
      const attempt = makeAttempt();
      buildWithQuiz(makeMixedQuiz(), attempt);

      await useCase.execute({
        attemptId: 'attempt-1',
        userId: STUDENT,
        answers: [{ questionId: '10', selectedOptionId: MCQ_CORRECT.toString() }], // no SA answer
      });

      expect(gradeRequests()).toHaveLength(0);
    });
  });
});
