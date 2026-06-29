import { ForbiddenException } from '@nestjs/common';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { QuizAttemptStatus } from '../../domain/quiz-attempt-status';
import {
  QuizAttemptLimitExceededException,
  QuizNotPublishedException,
} from '../../domain/exceptions/assessment.exceptions';
import { StartQuizAttemptUseCase } from './start-quiz-attempt.use-case';

const STUDENT = 'student-1';
const LESSON_ID = 5001n;
const TX = { __tx: true };

function makeQuiz(overrides: Partial<{ isPublished: boolean; maxAttempts: number | null }> = {}): QuizEntity {
  return new QuizEntity({
    id: 1n,
    lessonId: LESSON_ID,
    title: 'Quiz',
    description: null,
    passingScore: 70,
    totalMarks: 1,
    timeLimitMins: null,
    maxAttempts: overrides.maxAttempts ?? null,
    isPublished: overrides.isPublished ?? true,
    createdAt: new Date(),
    updatedAt: new Date(),
    questions: [],
  });
}

function inProgressAttempt(): QuizAttemptEntity {
  return new QuizAttemptEntity({
    id: 'existing-1',
    quizId: 1n,
    userId: STUDENT,
    status: QuizAttemptStatus.IN_PROGRESS,
    score: 0,
    isPassed: false,
    startedAt: new Date(),
    completedAt: null,
    expiresAt: null,
    answers: [],
  });
}

describe('StartQuizAttemptUseCase', () => {
  let quizzes: any;
  let attempts: any;
  let enrollment: any;
  let lessonCourse: any;
  let outbox: any;
  let prisma: any;
  let useCase: StartQuizAttemptUseCase;

  beforeEach(() => {
    quizzes = { findByLessonId: jest.fn().mockResolvedValue(makeQuiz()) };
    attempts = {
      findInProgressByUser: jest.fn().mockResolvedValue(null),
      countAttemptsByUserAndQuiz: jest.fn().mockResolvedValue(0),
      create: jest.fn(async (a: QuizAttemptEntity) => a),
    };
    enrollment = { getEnrollmentStatus: jest.fn().mockResolvedValue(EnrollmentStatus.ACTIVE) };
    lessonCourse = { resolveCourseId: jest.fn().mockResolvedValue(101n) };
    outbox = { publish: jest.fn().mockResolvedValue(undefined) };
    prisma = { $transaction: jest.fn((cb: any) => cb(TX)) };

    useCase = new StartQuizAttemptUseCase(
      quizzes, attempts, enrollment, lessonCourse, outbox, prisma,
    );
  });

  it('happy path → creates a new IN_PROGRESS attempt', async () => {
    const result = await useCase.execute({ lessonId: LESSON_ID, userId: STUDENT });

    expect(result.status).toBe(QuizAttemptStatus.IN_PROGRESS);
    expect(attempts.create).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(outbox.publish.mock.calls[0][1].eventName).toBe('assessment.quiz.attempt_started');
  });

  it('resumes an existing IN_PROGRESS attempt without creating a new one', async () => {
    attempts.findInProgressByUser.mockResolvedValue(inProgressAttempt());

    const result = await useCase.execute({ lessonId: LESSON_ID, userId: STUDENT });

    expect(result.attemptId).toBe('existing-1');
    expect(attempts.create).not.toHaveBeenCalled();
  });

  it('throws QuizAttemptLimitExceededException when maxAttempts reached', async () => {
    quizzes.findByLessonId.mockResolvedValue(makeQuiz({ maxAttempts: 2 }));
    attempts.countAttemptsByUserAndQuiz.mockResolvedValue(2);

    await expect(
      useCase.execute({ lessonId: LESSON_ID, userId: STUDENT }),
    ).rejects.toBeInstanceOf(QuizAttemptLimitExceededException);
    expect(attempts.create).not.toHaveBeenCalled();
  });

  it('throws QuizNotPublishedException when the quiz is not published', async () => {
    quizzes.findByLessonId.mockResolvedValue(makeQuiz({ isPublished: false }));

    await expect(
      useCase.execute({ lessonId: LESSON_ID, userId: STUDENT }),
    ).rejects.toBeInstanceOf(QuizNotPublishedException);
  });

  it('throws ForbiddenException when the student is not actively enrolled', async () => {
    enrollment.getEnrollmentStatus.mockResolvedValue(null);

    await expect(
      useCase.execute({ lessonId: LESSON_ID, userId: STUDENT }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(attempts.create).not.toHaveBeenCalled();
  });
});
