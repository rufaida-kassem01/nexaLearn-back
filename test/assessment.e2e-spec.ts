import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { GlobalExceptionFilter } from '../src/common/http/filters/global-exception.filter';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../src/auth/presentation/guards/optional-jwt-auth.guard';
import { CourseOwnerGuard } from '../src/courses/presentation/guards/course-owner.guard';
import { PrismaService } from '../src/prisma/prisma.service';
import { OutboxPublisher } from '../src/common/events/outbox.publisher';
import { EnrollmentStatus } from '../src/enrollment/domain/enrollment-status';
import { ENROLLMENT_ACCESS_PORT } from '../src/enrollment/domain/repositories/tokens';
import {
  QUIZ_ATTEMPT_REPOSITORY,
  QUIZ_REPOSITORY,
} from '../src/assessment/domain/repositories/tokens';
import { QuizEntity } from '../src/assessment/domain/entities/quiz.entity';
import { QuestionEntity } from '../src/assessment/domain/entities/question.entity';
import { QuestionOptionEntity } from '../src/assessment/domain/entities/question-option.entity';
import { QuizAttemptEntity } from '../src/assessment/domain/entities/quiz-attempt.entity';
import { QuestionType } from '../src/assessment/domain/question-type';
import { QuizAttemptStatus } from '../src/assessment/domain/quiz-attempt-status';
import { LessonCourseResolver } from '../src/assessment/application/services/lesson-course.resolver';
import { QuizGradingService } from '../src/assessment/application/services/quiz-grading.service';
import { AttemptFinalizerService } from '../src/assessment/application/services/attempt-finalizer.service';
import { GetQuizForLessonUseCase } from '../src/assessment/application/use-cases/get-quiz-for-lesson.use-case';
import { StartQuizAttemptUseCase } from '../src/assessment/application/use-cases/start-quiz-attempt.use-case';
import { SubmitQuizAttemptUseCase } from '../src/assessment/application/use-cases/submit-quiz-attempt.use-case';
import { GetAttemptResultUseCase } from '../src/assessment/application/use-cases/get-attempt-result.use-case';
import { ListMyAttemptsUseCase } from '../src/assessment/application/use-cases/list-my-attempts.use-case';
import { CreateQuizUseCase } from '../src/assessment/application/use-cases/create-quiz.use-case';
import { AddQuestionUseCase } from '../src/assessment/application/use-cases/add-question.use-case';
import { UpdateQuestionUseCase } from '../src/assessment/application/use-cases/update-question.use-case';
import { RemoveQuestionUseCase } from '../src/assessment/application/use-cases/remove-question.use-case';
import { PublishQuizUseCase } from '../src/assessment/application/use-cases/publish-quiz.use-case';
import { UnpublishQuizUseCase } from '../src/assessment/application/use-cases/unpublish-quiz.use-case';
import { InstructorQuizController } from '../src/assessment/presentation/controllers/instructor-quiz.controller';
import { StudentQuizController } from '../src/assessment/presentation/controllers/student-quiz.controller';

const STUDENT = 'student-1';
const COURSE_ID = '101';
const LESSON_ID = '5001';
const CORRECT = 100n;
const WRONG = 101n;

function publishedQuiz(): QuizEntity {
  const options = [
    new QuestionOptionEntity({ id: CORRECT, questionId: 10n, optionText: 'right', isCorrect: true, orderIndex: 1 }),
    new QuestionOptionEntity({ id: WRONG, questionId: 10n, optionText: 'wrong', isCorrect: false, orderIndex: 2 }),
  ];
  const question = new QuestionEntity({
    id: 10n, quizId: 1n, questionText: 'Q', type: QuestionType.MULTIPLE_CHOICE,
    points: 1, orderIndex: 1, options,
  });
  return new QuizEntity({
    id: 1n, lessonId: BigInt(LESSON_ID), title: 'Quiz', description: null, passingScore: 70,
    totalMarks: 1, timeLimitMins: null, maxAttempts: null, isPublished: true,
    createdAt: new Date(), updatedAt: new Date(), questions: [question],
  });
}

function attempt(expiresAt: Date | null = null): QuizAttemptEntity {
  return new QuizAttemptEntity({
    id: 'attempt-1', quizId: 1n, userId: STUDENT, status: QuizAttemptStatus.IN_PROGRESS,
    score: 0, isPassed: false, startedAt: new Date(), completedAt: null, expiresAt, answers: [],
  });
}

describe('Assessment quiz (e2e)', () => {
  let app: INestApplication;
  let quizRepo: any;
  let attemptRepo: any;
  let enrollmentAccess: any;
  let prismaMock: any;
  let createQuiz: { execute: jest.Mock };
  let courseOwnerAllowed = true;

  beforeAll(async () => {
    quizRepo = {
      findByLessonId: jest.fn(),
      findById: jest.fn(),
    };
    attemptRepo = {
      findInProgressByUser: jest.fn().mockResolvedValue(null),
      countAttemptsByUserAndQuiz: jest.fn().mockResolvedValue(0),
      create: jest.fn(async (a: QuizAttemptEntity) => a),
      findById: jest.fn(),
      save: jest.fn(async (a: QuizAttemptEntity) => a),
    };
    enrollmentAccess = {
      getEnrollmentStatus: jest.fn().mockResolvedValue(EnrollmentStatus.ACTIVE),
      isEnrolled: jest.fn().mockResolvedValue(true),
    };
    prismaMock = {
      course: { findUnique: jest.fn().mockResolvedValue({ instructorId: BigInt(99) }) },
      lesson: { findUnique: jest.fn().mockResolvedValue({ module: { courseId: BigInt(COURSE_ID) } }) },
      $transaction: jest.fn((cb: any) => cb({})),
    };
    createQuiz = { execute: jest.fn().mockResolvedValue({ id: '1', lessonId: LESSON_ID }) };
    const outbox = { publish: jest.fn().mockResolvedValue(undefined), publishMany: jest.fn().mockResolvedValue(undefined) };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [InstructorQuizController, StudentQuizController],
      providers: [
        // Instructor use-cases — mocked (authz is what these e2e cases exercise).
        { provide: CreateQuizUseCase, useValue: createQuiz },
        { provide: AddQuestionUseCase, useValue: { execute: jest.fn() } },
        { provide: UpdateQuestionUseCase, useValue: { execute: jest.fn() } },
        { provide: RemoveQuestionUseCase, useValue: { execute: jest.fn() } },
        { provide: PublishQuizUseCase, useValue: { execute: jest.fn() } },
        { provide: UnpublishQuizUseCase, useValue: { execute: jest.fn() } },
        { provide: GetAttemptResultUseCase, useValue: { execute: jest.fn() } },
        { provide: ListMyAttemptsUseCase, useValue: { execute: jest.fn() } },
        // Student use-cases — REAL, over mocked infrastructure.
        GetQuizForLessonUseCase,
        StartQuizAttemptUseCase,
        SubmitQuizAttemptUseCase,
        AttemptFinalizerService,
        QuizGradingService,
        LessonCourseResolver,
        { provide: QUIZ_REPOSITORY, useValue: quizRepo },
        { provide: QUIZ_ATTEMPT_REPOSITORY, useValue: attemptRepo },
        { provide: ENROLLMENT_ACCESS_PORT, useValue: enrollmentAccess },
        { provide: OutboxPublisher, useValue: outbox },
        { provide: PrismaService, useValue: prismaMock },
      ],
    })
      .overrideGuard(CourseOwnerGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { sub: 'instructor-1' };
          return courseOwnerAllowed;
        },
      })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { sub: STUDENT };
          return true;
        },
      })
      .overrideGuard(OptionalJwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { sub: STUDENT };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    courseOwnerAllowed = true;
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(EnrollmentStatus.ACTIVE);
    quizRepo.findByLessonId.mockResolvedValue(publishedQuiz());
    quizRepo.findById.mockResolvedValue(publishedQuiz());
    attemptRepo.findInProgressByUser.mockResolvedValue(null);
    attemptRepo.findById.mockResolvedValue(attempt());
  });

  it('1) instructor creates a quiz → 201', async () => {
    courseOwnerAllowed = true;
    await request(app.getHttpServer())
      .post(`/courses/${COURSE_ID}/lessons/${LESSON_ID}/quiz`)
      .send({ title: 'My Quiz', passingScore: 70 })
      .expect(201);
    expect(createQuiz.execute).toHaveBeenCalled();
  });

  it('2) non-owner (student) creating a quiz → 403', async () => {
    courseOwnerAllowed = false;
    const { body } = await request(app.getHttpServer())
      .post(`/courses/${COURSE_ID}/lessons/${LESSON_ID}/quiz`)
      .send({ title: 'My Quiz' })
      .expect(403);
    expect(body.success).toBe(false);
  });

  it('3) enrolled student gets quiz structure → 200 with no isCorrect on options', async () => {
    const { body } = await request(app.getHttpServer())
      .get(`/lessons/${LESSON_ID}/quiz`)
      .expect(200);

    expect(body.questions).toHaveLength(1);
    for (const option of body.questions[0].options) {
      expect(option).not.toHaveProperty('isCorrect');
    }
  });

  it('4) non-enrolled student gets quiz structure → 403', async () => {
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(null);
    await request(app.getHttpServer())
      .get(`/lessons/${LESSON_ID}/quiz`)
      .expect(403);
  });

  it('5) enrolled student starts an attempt → 201', async () => {
    const { body } = await request(app.getHttpServer())
      .post(`/lessons/${LESSON_ID}/quiz/attempt`)
      .expect(201);
    expect(body.attemptId).toBeDefined();
    expect(body.status).toBe('IN_PROGRESS');
  });

  it('6) non-enrolled student starts an attempt → 403', async () => {
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(null);
    await request(app.getHttpServer())
      .post(`/lessons/${LESSON_ID}/quiz/attempt`)
      .expect(403);
  });

  it('7) submit an attempt → 200 with score and isPassed', async () => {
    const { body } = await request(app.getHttpServer())
      .post(`/lessons/${LESSON_ID}/quiz/attempt/attempt-1/submit`)
      .send({ answers: [{ questionId: '10', selectedOptionId: CORRECT.toString() }] })
      .expect(200);

    expect(body.score).toBe(100);
    expect(body.isPassed).toBe(true);
  });

  it('8) submit an expired attempt → 422', async () => {
    attemptRepo.findById.mockResolvedValue(attempt(new Date(Date.now() - 60_000)));
    const { body } = await request(app.getHttpServer())
      .post(`/lessons/${LESSON_ID}/quiz/attempt/attempt-1/submit`)
      .send({ answers: [{ questionId: '10', selectedOptionId: CORRECT.toString() }] })
      .expect(422);
    expect(body.error.code).toBe('QUIZ_ATTEMPT_EXPIRED');
  });
});
