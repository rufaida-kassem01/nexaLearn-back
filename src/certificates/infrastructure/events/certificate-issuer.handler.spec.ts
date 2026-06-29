import { ConfigService } from '@nestjs/config';
import { CertificateIssuerHandler } from './certificate-issuer.handler';

const APP_URL = 'https://nexa.test';
const COURSE_ID = '101';
const USER_ID = 'student-1';
const INSTRUCTOR_ID = '900';

describe('CertificateIssuerHandler', () => {
  let handler: CertificateIssuerHandler;
  let dispatcher: { register: jest.Mock };
  let prisma: any;
  let outboxPublisher: { publish: jest.Mock; publishMany: jest.Mock };
  let config: ConfigService;
  let tx: any;
  let registeredHandler: (event: any) => Promise<void>;
  let quizPassedHandler: (event: any) => Promise<void>;

  const event = {
    id: 'evt-1',
    eventName: 'progress.course.completed',
    occurredAt: new Date().toISOString(),
    props: {
      userId: USER_ID,
      courseId: COURSE_ID,
      completedAt: '2026-06-01T00:00:00.000Z',
    },
  };

  const quizPassedEvent = {
    id: 'evt-2',
    eventName: 'assessment.quiz.attempt_passed',
    occurredAt: new Date().toISOString(),
    props: { userId: USER_ID, courseId: COURSE_ID },
  };

  // Default upsert echoes back the create payload (first-issuance behaviour).
  const upsertEcho = (args: any) => ({
    id: args.create.id,
    userId: args.create.userId,
    courseId: args.create.courseId,
    issuedAt: args.create.issuedAt,
    verificationCode: args.create.verificationCode,
    certificateUrl: args.create.certificateUrl,
    studentName: args.create.studentName,
    courseName: args.create.courseName,
    instructorName: args.create.instructorName,
    pdfUrl: null,
  });

  beforeEach(() => {
    tx = {
      projectionEventLedger: { create: jest.fn().mockResolvedValue({}) },
      user: { findUnique: jest.fn() },
      course: { findFirst: jest.fn() },
      instructorProfile: { findUnique: jest.fn() },
      certificate: { upsert: jest.fn().mockImplementation(upsertEcho) },
      // Phase 8 quiz gate. Defaults: course has no published quizzes (gate passes).
      quiz: { findMany: jest.fn().mockResolvedValue([]) },
      quizAttempt: { findMany: jest.fn().mockResolvedValue([]) },
      courseProgressView: {
        findUnique: jest.fn().mockResolvedValue({ courseCompletedEmitted: true }),
      },
    };
    prisma = { $transaction: jest.fn((cb: any) => cb(tx)) };
    outboxPublisher = {
      publish: jest.fn().mockResolvedValue(undefined),
      publishMany: jest.fn().mockResolvedValue(undefined),
    };
    config = { get: jest.fn().mockReturnValue(APP_URL) } as unknown as ConfigService;
    dispatcher = { register: jest.fn() };

    // Default fixtures: full names + instructor profile present.
    tx.user.findUnique.mockImplementation((args: any) => {
      if (args.where.id === USER_ID) {
        return { username: 'john_doe', firstName: 'John', lastName: 'Doe' };
      }
      if (args.where.id === INSTRUCTOR_ID) {
        return { username: 'prof_smith', firstName: 'Smith', lastName: null };
      }
      return null;
    });
    tx.course.findFirst.mockResolvedValue({
      title: 'NestJS',
      instructorId: BigInt(INSTRUCTOR_ID),
    });
    tx.instructorProfile.findUnique.mockResolvedValue({ displayName: 'Prof Smith' });

    handler = new CertificateIssuerHandler(
      dispatcher as any,
      prisma,
      outboxPublisher as any,
      config,
    );
    handler.onModuleInit();
    registeredHandler = dispatcher.register.mock.calls[0][1];
    quizPassedHandler = dispatcher.register.mock.calls[1][1];
  });

  it('registers for progress.course.completed', () => {
    expect(dispatcher.register).toHaveBeenCalledWith(
      'progress.course.completed',
      expect.any(Function),
    );
  });

  it('registers for assessment.quiz.attempt_passed', () => {
    expect(dispatcher.register).toHaveBeenCalledWith(
      'assessment.quiz.attempt_passed',
      expect.any(Function),
    );
  });

  it('issues a certificate with the correct snapshot data', async () => {
    await registeredHandler(event);

    expect(tx.certificate.upsert).toHaveBeenCalledTimes(1);
    const args = tx.certificate.upsert.mock.calls[0][0];
    expect(args.where).toEqual({
      userId_courseId: { userId: USER_ID, courseId: BigInt(COURSE_ID) },
    });
    expect(args.create.verificationCode).toMatch(/^[0-9a-f]{64}$/);
    expect(args.create.studentName).toBe('John Doe');
    expect(args.create.courseName).toBe('NestJS');
    expect(args.create.instructorName).toBe('Prof Smith');
  });

  it('falls back to username for the student when firstName/lastName are null', async () => {
    tx.user.findUnique.mockImplementation((args: any) => {
      if (args.where.id === USER_ID) {
        return { username: 'john_doe', firstName: null, lastName: null };
      }
      return { username: 'prof_smith', firstName: 'Smith', lastName: null };
    });

    await registeredHandler(event);

    const args = tx.certificate.upsert.mock.calls[0][0];
    expect(args.create.studentName).toBe('john_doe');
  });

  it('falls back to the instructor username when no InstructorProfile exists', async () => {
    tx.instructorProfile.findUnique.mockResolvedValue(null);
    tx.user.findUnique.mockImplementation((args: any) => {
      if (args.where.id === USER_ID) {
        return { username: 'john_doe', firstName: 'John', lastName: 'Doe' };
      }
      if (args.where.id === INSTRUCTOR_ID) {
        return { username: 'prof_smith', firstName: null, lastName: null };
      }
      return null;
    });

    await registeredHandler(event);

    const args = tx.certificate.upsert.mock.calls[0][0];
    expect(args.create.instructorName).toBe('prof_smith');
  });

  it('publishes certificate.issued to the outbox in the same transaction', async () => {
    await registeredHandler(event);

    expect(outboxPublisher.publish).toHaveBeenCalledTimes(1);
    const [txArg, publishedEvent] = outboxPublisher.publish.mock.calls[0];
    expect(txArg).toBe(tx); // same transaction reference
    expect(publishedEvent.eventName).toBe('certificate.issued');
    expect(publishedEvent.props.verificationCode).toMatch(/^[0-9a-f]{64}$/);
    expect(publishedEvent.props.verificationUrl).toBe(
      `${APP_URL}/certificates/${publishedEvent.props.verificationCode}/verify`,
    );
  });

  it('does not overwrite the snapshot on replay (upsert update is empty)', async () => {
    // Existing row: upsert returns the stored (old) snapshot, ignoring create.
    tx.certificate.upsert.mockResolvedValue({
      id: 'cert-existing',
      userId: USER_ID,
      courseId: BigInt(COURSE_ID),
      issuedAt: new Date('2026-05-01T00:00:00.000Z'),
      verificationCode: 'c'.repeat(64),
      certificateUrl: `${APP_URL}/certificates/${'c'.repeat(64)}/verify`,
      studentName: 'Old Name',
      courseName: 'Old Course',
      instructorName: 'Old Instructor',
      pdfUrl: null,
    });

    await registeredHandler(event);

    const args = tx.certificate.upsert.mock.calls[0][0];
    expect(args.update).toEqual({});
  });

  it('skips issuance when the projection ledger claim fails (already processed)', async () => {
    tx.projectionEventLedger.create.mockRejectedValue(new Error('duplicate'));

    await registeredHandler(event);

    expect(tx.certificate.upsert).not.toHaveBeenCalled();
    expect(outboxPublisher.publish).not.toHaveBeenCalled();
  });

  // ── Phase 8: quiz gate ───────────────────────────────────────────────────
  describe('quiz completion gate', () => {
    it('course.completed + no published quizzes → certificate issued', async () => {
      tx.quiz.findMany.mockResolvedValue([]);

      await registeredHandler(event);

      expect(tx.certificate.upsert).toHaveBeenCalledTimes(1);
    });

    it('course.completed + all published quizzes passed → certificate issued', async () => {
      tx.quiz.findMany.mockResolvedValue([{ id: 1n }, { id: 2n }]);
      tx.quizAttempt.findMany.mockResolvedValue([{ quizId: 1n }, { quizId: 2n }]);

      await registeredHandler(event);

      expect(tx.certificate.upsert).toHaveBeenCalledTimes(1);
    });

    it('course.completed + a quiz not passed → certificate NOT issued', async () => {
      tx.quiz.findMany.mockResolvedValue([{ id: 1n }, { id: 2n }]);
      tx.quizAttempt.findMany.mockResolvedValue([{ quizId: 1n }]); // quiz 2 unpassed

      await registeredHandler(event);

      expect(tx.certificate.upsert).not.toHaveBeenCalled();
      expect(outboxPublisher.publish).not.toHaveBeenCalled();
    });

    it('quiz passed after lessons done → re-trigger issues the certificate', async () => {
      // Lessons already complete; the final quiz pass is the last requirement.
      tx.courseProgressView.findUnique.mockResolvedValue({ courseCompletedEmitted: true });
      tx.quiz.findMany.mockResolvedValue([{ id: 1n }]);
      tx.quizAttempt.findMany.mockResolvedValue([{ quizId: 1n }]);

      await quizPassedHandler(quizPassedEvent);

      expect(tx.certificate.upsert).toHaveBeenCalledTimes(1);
    });

    it('quiz passed but lessons not finished → no certificate yet', async () => {
      tx.courseProgressView.findUnique.mockResolvedValue({ courseCompletedEmitted: false });

      await quizPassedHandler(quizPassedEvent);

      expect(tx.certificate.upsert).not.toHaveBeenCalled();
    });
  });
});
