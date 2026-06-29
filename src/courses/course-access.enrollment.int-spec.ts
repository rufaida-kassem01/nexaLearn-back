import { Test } from '@nestjs/testing';
import { ForbiddenException } from '@nestjs/common';
import { execSync } from 'node:child_process';
import { RoleName } from '@prisma/client';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { CoursesModule } from './courses.module';
import { GetLessonForUserUseCase } from './application/use-cases/get-lesson-for-user.use-case';
import { GetCourseContentForUserUseCase } from './application/use-cases/get-course-content-for-user.use-case';
import { EnrollUserInCourseUseCase } from '../enrollment/application/use-cases/enroll-user-in-course.use-case';
import { ConfirmEnrollmentPaymentUseCase } from '../enrollment/application/use-cases/confirm-enrollment-payment.use-case';
import { RefundEnrollmentUseCase } from '../enrollment/application/use-cases/refund-enrollment.use-case';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';

describe('Course access + enrollment (integration)', () => {
  let prisma: PrismaService;
  let getLesson: GetLessonForUserUseCase;
  let getContent: GetCourseContentForUserUseCase;
  let enroll: EnrollUserInCourseUseCase;
  let confirm: ConfirmEnrollmentPaymentUseCase;
  let refund: RefundEnrollmentUseCase;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
    execSync('npx prisma db seed', { stdio: 'inherit' });

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, CoursesModule],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    getLesson = moduleRef.get(GetLessonForUserUseCase);
    getContent = moduleRef.get(GetCourseContentForUserUseCase);
    enroll = moduleRef.get(EnrollUserInCourseUseCase);
    confirm = moduleRef.get(ConfirmEnrollmentPaymentUseCase);
    refund = moduleRef.get(RefundEnrollmentUseCase);
  });

  afterAll(async () => {
    if (enabled) await prisma.$disconnect();
    await stopTestContainers();
  });

  it('guest may load preview lesson; locked lesson is forbidden', async () => {
    if (!enabled) return;

    const instructor = await prisma.user.create({
      data: {
        id: '100',
        username: 'acc_inst',
        email: 'acc_inst@example.com',
        passwordHash: 'x',
        userRoles: {
          create: { role: { connect: { name: RoleName.INSTRUCTOR } } },
        },
      },
    });

    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructor.id),
        title: 'Access Int',
        status: 'PUBLISHED',
        modules: {
          create: {
            title: 'M1',
            orderIndex: 1,
            isPublished: true,
            lessons: {
              create: [
                {
                  title: 'Preview',
                  orderIndex: 1,
                  isPreview: true,
                  isPublished: false,
                  contentType: 'VIDEO',
                  contentUrl: 'https://example.com/p.mp4',
                },
                {
                  title: 'Deep',
                  orderIndex: 2,
                  isPreview: false,
                  isPublished: true,
                  contentType: 'VIDEO',
                  contentUrl: 'https://example.com/d.mp4',
                },
              ],
            },
          },
        },
      },
      include: { modules: { include: { lessons: true } } },
    });
    const previewLessonId = course.modules[0].lessons[0].id;
    const deepLessonId = course.modules[0].lessons[1].id;

    await expect(
      getLesson.execute({ lessonId: previewLessonId, userId: null }),
    ).resolves.toMatchObject({ title: 'Preview' });

    await expect(
      getLesson.execute({ lessonId: deepLessonId, userId: null }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await prisma.course.delete({ where: { id: course.id } });
    await prisma.user.delete({ where: { id: instructor.id } });
  });

  it('PENDING enrollment does not unlock lessons; confirm payment then ACTIVE; refund revokes', async () => {
    if (!enabled) return;

    const instructor = await prisma.user.create({
      data: {
        id: '101',
        username: 'acc_inst2',
        email: 'acc_inst2@example.com',
        passwordHash: 'x',
        userRoles: {
          create: { role: { connect: { name: RoleName.INSTRUCTOR } } },
        },
      },
    });
    const student = await prisma.user.create({
      data: {
        id: '201',
        username: 'acc_stu',
        email: 'acc_stu@example.com',
        passwordHash: 'x',
        userRoles: {
          create: { role: { connect: { name: RoleName.STUDENT } } },
        },
      },
    });

    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructor.id),
        title: 'Access Int 2',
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
                contentUrl: 'https://example.com/d2.mp4',
              },
            },
          },
        },
      },
      include: { modules: { include: { lessons: true } } },
    });
    const deepLessonId = course.modules[0].lessons[0].id;

    await enroll.execute({ userId: student.id, courseId: course.id });

    await expect(
      getLesson.execute({ lessonId: deepLessonId, userId: student.id }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await confirm.execute({ userId: student.id, courseId: course.id });

    await expect(
      getLesson.execute({ lessonId: deepLessonId, userId: student.id }),
    ).resolves.toMatchObject({ title: 'Deep' });

    await refund.execute({ userId: student.id, courseId: course.id });

    await expect(
      getLesson.execute({ lessonId: deepLessonId, userId: student.id }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await prisma.course.delete({ where: { id: course.id } });
    await prisma.user.deleteMany({ where: { id: { in: [instructor.id, student.id] } } });
  });

  it('instructor may load content on draft; student gets forbidden', async () => {
    if (!enabled) return;

    const instructor = await prisma.user.create({
      data: {
        id: '102',
        username: 'acc_inst3',
        email: 'acc_inst3@example.com',
        passwordHash: 'x',
        userRoles: {
          create: { role: { connect: { name: RoleName.INSTRUCTOR } } },
        },
      },
    });
    const student = await prisma.user.create({
      data: {
        id: '202',
        username: 'acc_stu2',
        email: 'acc_stu2@example.com',
        passwordHash: 'x',
        userRoles: {
          create: { role: { connect: { name: RoleName.STUDENT } } },
        },
      },
    });

    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructor.id),
        title: 'Draft Int',
        status: 'DRAFT',
        modules: {
          create: {
            title: 'M1',
            orderIndex: 1,
            isPublished: false,
            lessons: {
              create: {
                title: 'L1',
                orderIndex: 1,
                isPreview: false,
                isPublished: false,
                contentType: 'VIDEO',
                contentUrl: 'https://example.com/x.mp4',
              },
            },
          },
        },
      },
    });

    const tree = await getContent.execute({
      courseId: course.id,
      userId: instructor.id,
    });
    expect(tree.modules.length).toBeGreaterThan(0);

    await expect(
      getContent.execute({ courseId: course.id, userId: student.id }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await prisma.course.delete({ where: { id: course.id } });
    await prisma.user.deleteMany({ where: { id: { in: [instructor.id, student.id] } } });
  });

  it('content filtering marks locked lessons for anonymous viewers', async () => {
    if (!enabled) return;

    const instructor = await prisma.user.create({
      data: {
        id: '103',
        username: 'acc_inst4',
        email: 'acc_inst4@example.com',
        passwordHash: 'x',
        userRoles: {
          create: { role: { connect: { name: RoleName.INSTRUCTOR } } },
        },
      },
    });

    const course = await prisma.course.create({
      data: {
        instructorId: BigInt(instructor.id),
        title: 'Tree Int',
        status: 'PUBLISHED',
        modules: {
          create: {
            title: 'M1',
            orderIndex: 1,
            isPublished: true,
            lessons: {
              create: [
                {
                  title: 'Intro',
                  orderIndex: 1,
                  isPreview: true,
                  isPublished: false,
                  contentType: 'VIDEO',
                  contentUrl: 'https://example.com/i.mp4',
                },
                {
                  title: 'Advanced',
                  orderIndex: 2,
                  isPreview: false,
                  isPublished: true,
                  contentType: 'VIDEO',
                  contentUrl: 'https://example.com/a.mp4',
                },
              ],
            },
          },
        },
      },
      include: { modules: { include: { lessons: true } } },
    });

    const tree = await getContent.execute({ courseId: course.id, userId: null });
    expect(tree.modules[0].lessons).toEqual([
      { title: 'Intro', locked: false },
      { title: 'Advanced', locked: true },
    ]);

    await prisma.course.delete({ where: { id: course.id } });
    await prisma.user.delete({ where: { id: instructor.id } });
  });
});
