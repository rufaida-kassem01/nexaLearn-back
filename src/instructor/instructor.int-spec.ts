import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleName } from '@prisma/client';
import { execSync } from 'node:child_process';

import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { SignupUseCase } from '../auth/application/use-cases/signup.use-case';
import { SubmitInstructorApplicationUseCase } from './application/use-cases/submit-instructor-application.use-case';
import { ApproveInstructorApplicationUseCase } from './application/use-cases/approve-instructor-application.use-case';
import { RejectInstructorApplicationUseCase } from './application/use-cases/reject-instructor-application.use-case';
import {
  InstructorApplicationAlreadyExistsException,
  UserAlreadyInstructorException,
} from './domain/exceptions/instructor.exceptions';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';
import { EMAIL_ADAPTER } from '../auth/application/ports/email.adapter';

describe('Instructor onboarding flow (integration)', () => {
  let app: TestingModule;
  let prisma: PrismaService;
  let signup: SignupUseCase;
  let submitApp: SubmitInstructorApplicationUseCase;
  let approveApp: ApproveInstructorApplicationUseCase;
  let rejectApp: RejectInstructorApplicationUseCase;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
    execSync('npx ts-node prisma/seed.ts', { stdio: 'inherit' });
  });

  afterAll(async () => {
    await stopTestContainers();
  });

  beforeEach(async () => {
    if (!enabled) return;
    app = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(EMAIL_ADAPTER)
      .useValue({
        sendEmailVerification: jest.fn().mockResolvedValue(undefined),
        sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
        sendWelcomeEmail: jest.fn().mockResolvedValue(undefined),
      })
      .compile();

    prisma = app.get(PrismaService);
    signup = app.get(SignupUseCase);
    submitApp = app.get(SubmitInstructorApplicationUseCase);
    approveApp = app.get(ApproveInstructorApplicationUseCase);
    rejectApp = app.get(RejectInstructorApplicationUseCase);
  });

  afterEach(async () => {
    if (!enabled) return;
    await app.close();
  });

  function makeEmail(label: string) {
    return `instructor-int-${label}-${Date.now()}@example.com`;
  }

  async function createUser(label: string) {
    const result = await signup.execute({
      username: `user-${label}-${Date.now()}`,
      email: makeEmail(label),
      password: 'StrongPass123!',
      clientIp: '127.0.0.1',
      userAgent: 'test',
    });
    return result.user.id;
  }

  async function createAdmin(label: string) {
    const result = await signup.execute({
      username: `admin-${label}-${Date.now()}`,
      email: makeEmail(`admin-${label}`),
      password: 'AdminPass123!',
      clientIp: '127.0.0.1',
      userAgent: 'test',
    });
    const adminRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.ADMIN },
    });
    await prisma.userRole.create({
      data: { userId: result.user.id, roleId: adminRole.id },
    });
    return result.user.id;
  }

  it('full flow: submit → approve application, user becomes instructor', async () => {
    if (!enabled) return;
    const userId = await createUser('full');
    const adminId = await createAdmin('full');

    const { applicationId } = await submitApp.execute({ userId });
    expect(applicationId).toBeDefined();

    const dbApp = await prisma.instructorApplication.findUnique({
      where: { id: applicationId },
    });
    expect(dbApp).not.toBeNull();
    expect(dbApp!.status).toBe('PENDING');

    await approveApp.execute({ applicationId, reviewedBy: adminId });

    const approved = await prisma.instructorApplication.findUnique({
      where: { id: applicationId },
    });
    expect(approved!.status).toBe('APPROVED');
    expect(approved!.reviewedBy).toBe(adminId);

    const userRoles = await prisma.userRole.findMany({
      where: { userId },
      include: { role: true },
    });
    const instructorRole = userRoles.find(
      (r) => r.role.name === RoleName.INSTRUCTOR,
    );
    expect(instructorRole).toBeDefined();

    const profile = await prisma.instructorProfile.findUnique({
      where: { userId },
    });
    expect(profile).not.toBeNull();
    expect(profile!.displayName).toBeDefined();
    expect(profile!.isPublic).toBe(true);
  }, 30000);

  it('rejects duplicate PENDING application', async () => {
    if (!enabled) return;
    const userId = await createUser('dup');

    await submitApp.execute({ userId });

    await expect(
      submitApp.execute({ userId }),
    ).rejects.toThrow(InstructorApplicationAlreadyExistsException);
  }, 30000);

  it('allows resubmission after rejection', async () => {
    if (!enabled) return;
    const userId = await createUser('resubmit');
    const adminId = await createAdmin('resubmit');

    const { applicationId } = await submitApp.execute({ userId });
    await rejectApp.execute({
      applicationId,
      reviewedBy: adminId,
      rejectionReason: 'Insufficient qualifications',
    });

    const { applicationId: newId } = await submitApp.execute({ userId });
    expect(newId).not.toBe(applicationId);
  }, 30000);

  it('prevents application if already an instructor', async () => {
    if (!enabled) return;
    const userId = await createUser('already');
    const adminId = await createAdmin('already');

    const { applicationId } = await submitApp.execute({ userId });
    await approveApp.execute({ applicationId, reviewedBy: adminId });

    await expect(
      submitApp.execute({ userId }),
    ).rejects.toThrow(UserAlreadyInstructorException);
  }, 30000);

  it('rejects approval from non-admin user', async () => {
    if (!enabled) return;
    const userId = await createUser('nonadmin');
    const nonAdminId = await createUser('nonadmin-other');

    const { applicationId } = await submitApp.execute({ userId });

    await expect(
      approveApp.execute({ applicationId, reviewedBy: nonAdminId }),
    ).rejects.toThrow(ForbiddenException);
  }, 30000);
});
