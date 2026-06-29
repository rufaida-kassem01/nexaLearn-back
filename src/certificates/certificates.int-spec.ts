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
import { CertificatesModule } from './certificates.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { NOTIFICATION_EMAIL_ADAPTER } from '../notifications/application/ports/notification-email.adapter';
import { OutboxProcessorService } from '../events/outbox-processor.service';
import { UpdateLessonProgressUseCase } from '../progress/application/use-cases/update-lesson-progress.use-case';
import { EnrollUserInCourseUseCase } from '../enrollment/application/use-cases/enroll-user-in-course.use-case';
import { ConfirmEnrollmentPaymentUseCase } from '../enrollment/application/use-cases/confirm-enrollment-payment.use-case';
import { VerifyCertificateUseCase } from './application/use-cases/verify-certificate.use-case';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';

// Real DB (testcontainers). Mirrors progress-flow.int-spec.ts: db push + seed,
// drive progress to 100%, drain the outbox, then assert certificate + verify.
describe('Certificates flow (integration)', () => {
  let prisma: PrismaService;
  let updateProgress: UpdateLessonProgressUseCase;
  let outbox: OutboxProcessorService;
  let enroll: EnrollUserInCourseUseCase;
  let confirm: ConfirmEnrollmentPaymentUseCase;
  let verifyCertificate: VerifyCertificateUseCase;
  const sendCertificateReady = jest.fn().mockResolvedValue(undefined);
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    process.env.APP_URL = 'https://nexa.test';
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
    execSync('npx prisma db seed', { stdio: 'inherit' });

    const moduleRef = await Test.createTestingModule({
      imports: [
        PrismaModule,
        EventsModule,
        CoursesModule,
        EnrollmentModule,
        ProgressModule,
        StreakModule,
        CertificatesModule,
        NotificationsModule,
      ],
    })
      // Capture certificate emails without hitting Resend.
      .overrideProvider(NOTIFICATION_EMAIL_ADAPTER)
      .useValue({
        sendNewReviewToInstructor: jest.fn().mockResolvedValue(undefined),
        sendCertificateReady,
      })
      .compile();

    prisma = moduleRef.get(PrismaService);
    updateProgress = moduleRef.get(UpdateLessonProgressUseCase);
    outbox = moduleRef.get(OutboxProcessorService);
    enroll = moduleRef.get(EnrollUserInCourseUseCase);
    confirm = moduleRef.get(ConfirmEnrollmentPaymentUseCase);
    verifyCertificate = moduleRef.get(VerifyCertificateUseCase);
  });

  afterAll(async () => {
    if (enabled) await prisma.$disconnect();
    await stopTestContainers();
  });

  async function drainOutbox(times = 6): Promise<void> {
    for (let i = 0; i < times; i++) {
      await (outbox as any).tick();
    }
  }

  async function seedCompletedCourse(suffix: string): Promise<{
    studentId: string;
    courseId: bigint;
  }> {
    const instructor = await prisma.user.create({
      data: {
        id: `c_inst_${suffix}`,
        username: `c_inst_${suffix}`,
        email: `c_inst_${suffix}@example.com`,
        passwordHash: 'x',
        firstName: 'Prof',
        lastName: 'Smith',
        userRoles: { create: { role: { connect: { name: RoleName.INSTRUCTOR } } } },
      },
    });
    const student = await prisma.user.create({
      data: {
        id: `c_stu_${suffix}`,
        username: `c_stu_${suffix}`,
        email: `c_stu_${suffix}@example.com`,
        passwordHash: 'x',
        firstName: 'John',
        lastName: 'Doe',
        userRoles: { create: { role: { connect: { name: RoleName.STUDENT } } } },
      },
    });
    await prisma.instructorProfile.create({
      data: { userId: instructor.id, displayName: 'Prof Smith' },
    });

    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructor.id),
        title: 'Verifiable NestJS',
        status: 'PUBLISHED',
        modules: {
          create: {
            title: 'M1',
            orderIndex: 1,
            isPublished: true,
            lessons: {
              create: {
                title: 'L1',
                orderIndex: 1,
                isPreview: false,
                isPublished: true,
                contentType: 'VIDEO',
                contentUrl: 'https://example.com/1.mp4',
                durationSecs: 100,
              },
            },
          },
        },
      },
      include: { modules: { include: { lessons: true } } },
    });
    const lesson = course.modules[0].lessons[0];

    await enroll.execute({ userId: student.id, courseId: course.id });
    await confirm.execute({ userId: student.id, courseId: course.id });

    await updateProgress.execute({
      userId: student.id,
      lessonId: lesson.id,
      watchedSeconds: 100,
      lastPosition: 100,
      idempotencyKey: `c_k_${suffix}`,
    });
    await drainOutbox(6); // lesson completed -> course completed -> certificate -> notification

    return { studentId: student.id, courseId: course.id };
  }

  it('issues a verifiable certificate and verifies it publicly', async () => {
    if (!enabled) return;

    const { studentId, courseId } = await seedCompletedCourse('verify');

    const cert = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
    });
    expect(cert).not.toBeNull();
    expect(cert!.verificationCode).toMatch(/^[0-9a-f]{64}$/);
    expect(cert!.studentName).toBe('John Doe');
    expect(cert!.courseName).toBe('Verifiable NestJS');
    expect(cert!.instructorName).toBe('Prof Smith');

    const view = await verifyCertificate.execute({
      verificationCode: cert!.verificationCode,
    });
    expect(view).not.toBeNull();
    expect(view).toMatchObject({
      studentName: 'John Doe',
      courseName: 'Verifiable NestJS',
      instructorName: 'Prof Smith',
      platformName: 'Nexa-Learn',
      verificationUrl: `https://nexa.test/certificates/${cert!.verificationCode}/verify`,
    });
  });

  it('sends a certificate-ready email on issuance', async () => {
    if (!enabled) return;

    sendCertificateReady.mockClear();
    const { studentId, courseId } = await seedCompletedCourse('email');

    const cert = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
    });
    expect(cert).not.toBeNull();

    // NOTE: this codebase has no notification-persistence table; the Notification
    // context is email-only. We assert the email adapter received the call with
    // the verification URL instead of querying a notifications row.
    expect(sendCertificateReady).toHaveBeenCalledTimes(1);
    const [to, payload] = sendCertificateReady.mock.calls[0];
    expect(to).toBe(`c_stu_email@example.com`);
    expect(payload).toMatchObject({
      studentName: 'John Doe',
      courseName: 'Verifiable NestJS',
      verificationUrl: `https://nexa.test/certificates/${cert!.verificationCode}/verify`,
    });
  });

  it('backfills verification_code for a legacy NULL row via gen_random_bytes()', async () => {
    if (!enabled) return;

    // Simulate a pre-Phase-6 certificate by nulling the verification code.
    const legacy = await seedCompletedCourse('legacy');
    await prisma.$executeRawUnsafe(
      `UPDATE "certificates" SET "verification_code" = NULL WHERE "user_id" = $1`,
      legacy.studentId,
    );

    // The backfill statement from the Phase 6 migration (pgcrypto required).
    await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
    await prisma.$executeRawUnsafe(
      `UPDATE "certificates"
         SET "verification_code" = encode(gen_random_bytes(32), 'hex')
       WHERE "verification_code" IS NULL`,
    );

    const rows = await prisma.$queryRawUnsafe<Array<{ verification_code: string }>>(
      `SELECT "verification_code" FROM "certificates" WHERE "user_id" = $1`,
      legacy.studentId,
    );
    expect(rows[0].verification_code).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].verification_code).toHaveLength(64);
  });
});
