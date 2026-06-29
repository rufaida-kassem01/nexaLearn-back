import { Test } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { execSync } from 'node:child_process';
import { RoleName } from '@prisma/client';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { CoursesModule } from '../courses/courses.module';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { ProgressModule } from './progress.module';
import { StreakModule } from '../streak/streak.module';
import { CertificatesModule } from '../certificates/certificates.module';
import { EventsModule } from '../events/events.module';
import { UpdateLessonProgressUseCase } from './application/use-cases/update-lesson-progress.use-case';
import { OutboxProcessorService } from '../events/outbox-processor.service';
import { LessonCompletedEvent } from './domain/events/progress.events';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';
import { EnrollUserInCourseUseCase } from '../enrollment/application/use-cases/enroll-user-in-course.use-case';
import { ConfirmEnrollmentPaymentUseCase } from '../enrollment/application/use-cases/confirm-enrollment-payment.use-case';

describe('Progress flow (integration)', () => {
  let prisma: PrismaService;
  let updateProgress: UpdateLessonProgressUseCase;
  let outbox: OutboxProcessorService;
  let enroll: EnrollUserInCourseUseCase;
  let confirm: ConfirmEnrollmentPaymentUseCase;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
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
      ],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    updateProgress = moduleRef.get(UpdateLessonProgressUseCase);
    outbox = moduleRef.get(OutboxProcessorService);
    enroll = moduleRef.get(EnrollUserInCourseUseCase);
    confirm = moduleRef.get(ConfirmEnrollmentPaymentUseCase);
  });

  afterAll(async () => {
    if (enabled) await prisma.$disconnect();
    await stopTestContainers();
  });

  async function drainOutbox(times: number = 3) {
    for (let i = 0; i < times; i++) {
      await (outbox as any).tick();
    }
  }

  it('monotonic progress, completion, projections, certificate, streak', async () => {
    if (!enabled) return;

    const instructor = await prisma.user.create({
      data: {
        id: 'p_inst',
        username: 'p_inst',
        email: 'p_inst@example.com',
        passwordHash: 'x',
        userRoles: { create: { role: { connect: { name: RoleName.INSTRUCTOR } } } },
      },
    });
    const student = await prisma.user.create({
      data: {
        id: 'p_stu',
        username: 'p_stu',
        email: 'p_stu@example.com',
        passwordHash: 'x',
        userRoles: { create: { role: { connect: { name: RoleName.STUDENT } } } },
      },
    });

    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructor.id),
        title: 'Progress Int',
        status: 'PUBLISHED',
        modules: {
          create: {
            title: 'M1',
            orderIndex: 1,
            isPublished: true,
            lessons: {
              create: [
                {
                  title: 'L1',
                  orderIndex: 1,
                  isPreview: false,
                  isPublished: true,
                  contentType: 'VIDEO',
                  contentUrl: 'https://example.com/1.mp4',
                  durationSecs: 100,
                },
                {
                  title: 'L2',
                  orderIndex: 2,
                  isPreview: false,
                  isPublished: true,
                  contentType: 'VIDEO',
                  contentUrl: 'https://example.com/2.mp4',
                  durationSecs: 100,
                },
              ],
            },
          },
        },
      },
      include: { modules: { include: { lessons: true } } },
    });
    const [l1, l2] = course.modules[0].lessons;

    await enroll.execute({ userId: student.id, courseId: course.id });
    await confirm.execute({ userId: student.id, courseId: course.id });

    // 1) Progress increases stored
    const r1 = await updateProgress.execute({
      userId: student.id,
      lessonId: l1.id,
      watchedSeconds: 10,
      lastPosition: 10,
      idempotencyKey: 'k1',
    });
    expect(r1.watchedSeconds).toBe(10);

    // 2) Lower progress ignored
    const r2 = await updateProgress.execute({
      userId: student.id,
      lessonId: l1.id,
      watchedSeconds: 5,
      lastPosition: 5,
      idempotencyKey: 'k2',
    });
    expect(r2.watchedSeconds).toBe(10);

    // 3) Completion triggers event -> projections updated
    await updateProgress.execute({
      userId: student.id,
      lessonId: l1.id,
      watchedSeconds: 80,
      lastPosition: 80,
      idempotencyKey: 'k3',
    });
    await drainOutbox(3);

    const resume = await prisma.resumeView.findUnique({
      where: { userId_courseId: { userId: student.id, courseId: course.id } },
    });
    // Resume should never point to a completed lesson if a next lesson exists
    expect(resume?.lastLessonId.toString()).toBe(l2.id.toString());
    expect(resume?.lastPosition).toBe(0);

    const courseProgress1 = await prisma.courseProgressView.findUnique({
      where: { userId_courseId: { userId: student.id, courseId: course.id } },
    });
    expect(courseProgress1?.completedLessons).toBe(1);

    const streak = await prisma.userStreak.findUnique({ where: { userId: student.id } });
    expect(streak?.currentStreak).toBe(1);

    // complete second lesson to trigger course completion -> certificate
    await updateProgress.execute({
      userId: student.id,
      lessonId: l2.id,
      watchedSeconds: 80,
      lastPosition: 80,
      idempotencyKey: 'k4',
    });
    await drainOutbox(5); // lesson completion -> course completed -> certificate

    const courseProgress2 = await prisma.courseProgressView.findUnique({
      where: { userId_courseId: { userId: student.id, courseId: course.id } },
    });
    expect(courseProgress2?.progressPercentage).toBe(100);

    const cert = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: student.id, courseId: course.id } },
    });
    expect(cert?.certificateUrl).toContain('https://example.com/certificates/');

    // Replay: insert a duplicate LessonCompleted event with same payload event id but different outbox row id.
    const dupe = new LessonCompletedEvent({
      userId: student.id,
      courseId: course.id.toString(),
      lessonId: l2.id.toString(),
      watchedSeconds: 80,
      completedAt: new Date().toISOString(),
    });
    // Force same event id as previously processed by reusing dupe payload id via manual override.
    const originalProcessed = await prisma.projectionEventLedger.findFirst({
      where: { handlerName: 'ProgressProjectionsHandler.onLessonCompleted' },
      orderBy: { processedAt: 'desc' },
    });
    if (originalProcessed) {
      (dupe as any).id = originalProcessed.eventId;
    }
    await prisma.outboxEvent.create({
      data: {
        id: `replay-${Date.now()}`, // different outbox row id
        eventName: dupe.eventName,
        payload: dupe as any,
        status: 'PENDING',
        retries: 0,
      },
    });
    await drainOutbox(2);

    const courseProgressAfterReplay = await prisma.courseProgressView.findUnique({
      where: { userId_courseId: { userId: student.id, courseId: course.id } },
    });
    expect(courseProgressAfterReplay?.completedLessons).toBe(2);
    expect(courseProgressAfterReplay?.courseCompletedEmitted).toBe(true);

    await prisma.course.delete({ where: { id: course.id } });
    await prisma.user.deleteMany({ where: { id: { in: [instructor.id, student.id] } } });
  });

  it('unauthorized user blocked by access control', async () => {
    if (!enabled) return;

    const instructor = await prisma.user.create({
      data: {
        id: 'p_inst2',
        username: 'p_inst2',
        email: 'p_inst2@example.com',
        passwordHash: 'x',
        userRoles: { create: { role: { connect: { name: RoleName.INSTRUCTOR } } } },
      },
    });
    const student = await prisma.user.create({
      data: {
        id: 'p_stu2',
        username: 'p_stu2',
        email: 'p_stu2@example.com',
        passwordHash: 'x',
        userRoles: { create: { role: { connect: { name: RoleName.STUDENT } } } },
      },
    });

    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructor.id),
        title: 'Progress Int 2',
        status: 'PUBLISHED',
        modules: {
          create: {
            title: 'M1',
            orderIndex: 1,
            isPublished: true,
            lessons: {
              create: {
                title: 'Deep',
                orderIndex: 1,
                isPreview: false,
                isPublished: true,
                contentType: 'VIDEO',
                contentUrl: 'https://example.com/x.mp4',
                durationSecs: 100,
              },
            },
          },
        },
      },
      include: { modules: { include: { lessons: true } } },
    });

    const lessonId = course.modules[0].lessons[0].id;

    await expect(
      updateProgress.execute({
        userId: student.id,
        lessonId,
        watchedSeconds: 10,
        lastPosition: 10,
        idempotencyKey: 'k',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await prisma.course.delete({ where: { id: course.id } });
    await prisma.user.deleteMany({ where: { id: { in: [instructor.id, student.id] } } });
  });
});

