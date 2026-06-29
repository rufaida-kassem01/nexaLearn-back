import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { RoleName } from '@prisma/client';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { EventsModule } from '../events/events.module';
import { CoursesModule } from '../courses/courses.module';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { ProgressModule } from '../progress/progress.module';
import { StreakModule } from '../streak/streak.module';
import { CertificatesModule } from '../certificates/certificates.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { NOTIFICATION_EMAIL_ADAPTER } from '../notifications/application/ports/notification-email.adapter';
import { OutboxProcessorService } from '../events/outbox-processor.service';
import { UpdateLessonProgressUseCase } from '../progress/application/use-cases/update-lesson-progress.use-case';
import { EnrollUserInCourseUseCase } from '../enrollment/application/use-cases/enroll-user-in-course.use-case';
import { ConfirmEnrollmentPaymentUseCase } from '../enrollment/application/use-cases/confirm-enrollment-payment.use-case';
import { AssessmentModule } from './assessment.module';
import { CreateQuizUseCase } from './application/use-cases/create-quiz.use-case';
import { AddQuestionUseCase } from './application/use-cases/add-question.use-case';
import { PublishQuizUseCase } from './application/use-cases/publish-quiz.use-case';
import { StartQuizAttemptUseCase } from './application/use-cases/start-quiz-attempt.use-case';
import { SubmitQuizAttemptUseCase } from './application/use-cases/submit-quiz-attempt.use-case';
import { QuestionType } from './domain/question-type';
import { startTestContainers, stopTestContainers } from '../../test/testcontainers.env';

// Real DB (testcontainers, RUN_TESTCONTAINERS=1). Drives the full quiz lifecycle
// and the quiz↔certificate interaction through the live modules + outbox.
describe('Assessment quiz flow (integration)', () => {
  let prisma: PrismaService;
  let outbox: OutboxProcessorService;
  let createQuiz: CreateQuizUseCase;
  let addQuestion: AddQuestionUseCase;
  let publishQuiz: PublishQuizUseCase;
  let startAttempt: StartQuizAttemptUseCase;
  let submitAttempt: SubmitQuizAttemptUseCase;
  let updateProgress: UpdateLessonProgressUseCase;
  let enroll: EnrollUserInCourseUseCase;
  let confirm: ConfirmEnrollmentPaymentUseCase;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    process.env.APP_URL = 'https://nexa.test';
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
    execSync('npx prisma db seed', { stdio: 'inherit' });

    const moduleRef = await Test.createTestingModule({
      imports: [
        PrismaModule, EventsModule, CoursesModule, EnrollmentModule,
        ProgressModule, StreakModule, CertificatesModule, NotificationsModule,
        AssessmentModule,
      ],
    })
      .overrideProvider(NOTIFICATION_EMAIL_ADAPTER)
      .useValue({
        sendNewReviewToInstructor: jest.fn().mockResolvedValue(undefined),
        sendCertificateReady: jest.fn().mockResolvedValue(undefined),
      })
      .compile();

    prisma = moduleRef.get(PrismaService);
    outbox = moduleRef.get(OutboxProcessorService);
    createQuiz = moduleRef.get(CreateQuizUseCase);
    addQuestion = moduleRef.get(AddQuestionUseCase);
    publishQuiz = moduleRef.get(PublishQuizUseCase);
    startAttempt = moduleRef.get(StartQuizAttemptUseCase);
    submitAttempt = moduleRef.get(SubmitQuizAttemptUseCase);
    updateProgress = moduleRef.get(UpdateLessonProgressUseCase);
    enroll = moduleRef.get(EnrollUserInCourseUseCase);
    confirm = moduleRef.get(ConfirmEnrollmentPaymentUseCase);
  }, 120000);

  afterAll(async () => {
    if (enabled) await prisma.$disconnect();
    await stopTestContainers();
  });

  async function drainOutbox(times = 8): Promise<void> {
    for (let i = 0; i < times; i++) await (outbox as any).tick();
  }

  let seq = 1000;
  async function seedCourseWithLesson(suffix: string) {
    const instructorId = String(900000 + seq++); // numeric so BigInt() is valid
    const studentId = `q_stu_${suffix}`;
    await prisma.user.create({
      data: {
        id: instructorId, username: `q_inst_${suffix}`, email: `q_inst_${suffix}@ex.com`,
        passwordHash: 'x', firstName: 'Prof', lastName: 'Q',
        userRoles: { create: { role: { connect: { name: RoleName.INSTRUCTOR } } } },
      },
    });
    await prisma.instructorProfile.create({
      data: { userId: instructorId, displayName: 'Prof Q' },
    });
    await prisma.user.create({
      data: {
        id: studentId, username: `q_stu_${suffix}`, email: `q_stu_${suffix}@ex.com`,
        passwordHash: 'x', firstName: 'Jane', lastName: 'Doe',
        userRoles: { create: { role: { connect: { name: RoleName.STUDENT } } } },
      },
    });

    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructorId), title: `Quiz Course ${suffix}`, status: 'PUBLISHED',
        modules: {
          create: {
            title: 'M1', orderIndex: 1, isPublished: true,
            lessons: {
              create: {
                title: 'L1', orderIndex: 1, isPreview: false, isPublished: true,
                contentType: 'VIDEO', contentUrl: 'https://ex.com/1.mp4', durationSecs: 100,
              },
            },
          },
        },
      },
      include: { modules: { include: { lessons: true } } },
    });
    return {
      instructorId, studentId, courseId: course.id,
      lessonId: course.modules[0].lessons[0].id,
    };
  }

  async function buildPublishedQuiz(
    instructorId: string,
    courseId: bigint,
    lessonId: bigint,
    questionCount: number,
    passingScore = 70,
  ) {
    await createQuiz.execute({ instructorId, courseId, lessonId, title: 'Quiz', passingScore });
    for (let i = 0; i < questionCount; i++) {
      await addQuestion.execute({
        lessonId, instructorId, questionText: `Q${i + 1}`, type: QuestionType.MULTIPLE_CHOICE,
        points: 1,
        options: [
          { optionText: 'wrong', isCorrect: false },
          { optionText: 'right', isCorrect: true },
        ],
      });
    }
    await publishQuiz.execute({ lessonId, instructorId, courseId });

    const quiz = await prisma.quiz.findFirstOrThrow({
      where: { lessonId },
      include: { questions: { include: { options: true } } },
    });
    return quiz;
  }

  /** The correct selectedOptionId for each question, ready for submit(). */
  function correctAnswers(quiz: { questions: Array<{ id: bigint; options: Array<{ id: bigint; isCorrect: boolean }> }> }) {
    return quiz.questions.map((q) => ({
      questionId: q.id.toString(),
      selectedOptionId: q.options.find((o) => o.isCorrect)!.id.toString(),
    }));
  }

  it('Test 1: full lifecycle — create, add 3 questions, publish, attempt, all correct → 100/passed', async () => {
    if (!enabled) return;
    const { instructorId, studentId, courseId, lessonId } = await seedCourseWithLesson('life');
    await enroll.execute({ userId: studentId, courseId });
    await confirm.execute({ userId: studentId, courseId });

    const quiz = await buildPublishedQuiz(instructorId, courseId, lessonId, 3);

    const started = await startAttempt.execute({ lessonId, userId: studentId });
    const result = await submitAttempt.execute({
      attemptId: started.attemptId, userId: studentId, answers: correctAnswers(quiz),
    });

    expect(result.isPassed).toBe(true);
    expect(result.score).toBe(100);

    await drainOutbox();
    const passedEvents = await prisma.outboxEvent.findMany({
      where: { eventName: 'assessment.quiz.attempt_passed' },
    });
    expect(passedEvents.length).toBeGreaterThanOrEqual(1);
  });

  it('Test 2: quiz blocks the certificate until passed (Phase 8 re-trigger then issues it)', async () => {
    if (!enabled) return;
    const { instructorId, studentId, courseId, lessonId } = await seedCourseWithLesson('block');
    await enroll.execute({ userId: studentId, courseId });
    await confirm.execute({ userId: studentId, courseId });

    const quiz = await buildPublishedQuiz(instructorId, courseId, lessonId, 1);

    // Student finishes the lesson (100% progress) but has NOT taken the quiz.
    await updateProgress.execute({
      userId: studentId, lessonId, watchedSeconds: 100, lastPosition: 100,
      idempotencyKey: `q_block_${studentId}`,
    });
    await drainOutbox();

    const certBefore = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
    });
    expect(certBefore).toBeNull(); // blocked: quiz not passed

    // Now pass the quiz. Phase 8 closes the gap: the attempt_passed event
    // re-triggers issuance because the lessons are already complete.
    const started = await startAttempt.execute({ lessonId, userId: studentId });
    await submitAttempt.execute({
      attemptId: started.attemptId, userId: studentId, answers: correctAnswers(quiz),
    });
    await drainOutbox();

    const certAfter = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
    });
    expect(certAfter).not.toBeNull();
  });

  it('Test 3: retry after a failed attempt — second attempt passes', async () => {
    if (!enabled) return;
    const { instructorId, studentId, courseId, lessonId } = await seedCourseWithLesson('retry');
    await enroll.execute({ userId: studentId, courseId });
    await confirm.execute({ userId: studentId, courseId });

    const quiz = await buildPublishedQuiz(instructorId, courseId, lessonId, 1);
    const wrong = quiz.questions.map((q) => ({
      questionId: q.id.toString(),
      selectedOptionId: q.options.find((o) => !o.isCorrect)!.id.toString(),
    }));

    const first = await startAttempt.execute({ lessonId, userId: studentId });
    const firstResult = await submitAttempt.execute({
      attemptId: first.attemptId, userId: studentId, answers: wrong,
    });
    expect(firstResult.isPassed).toBe(false);

    const second = await startAttempt.execute({ lessonId, userId: studentId });
    const secondResult = await submitAttempt.execute({
      attemptId: second.attemptId, userId: studentId, answers: correctAnswers(quiz),
    });
    expect(secondResult.isPassed).toBe(true);
  });
});
