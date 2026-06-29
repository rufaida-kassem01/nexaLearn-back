import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken } from './application/services/token-generation.service';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';
import { SendEmailVerificationUseCase } from './application/use-cases/send-email-verification.use-case';
import { VerifyEmailUseCase } from './application/use-cases/verify-email.use-case';
import { EMAIL_ADAPTER } from './application/ports/email.adapter';

describe('Email verification flow (integration)', () => {
  let app: TestingModule;
  let prisma: PrismaService;
  let sendVerification: SendEmailVerificationUseCase;
  let verifyEmail: VerifyEmailUseCase;
  let sendPasswordResetEmail: jest.Mock;
  let sendWelcomeEmail: jest.Mock;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
  });

  afterAll(async () => {
    await stopTestContainers();
  });

  beforeEach(async () => {
    if (!enabled) return;
    sendPasswordResetEmail = jest.fn().mockResolvedValue(undefined);
    sendWelcomeEmail = jest.fn().mockResolvedValue(undefined);

    app = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(EMAIL_ADAPTER)
      .useValue({
        sendEmailVerification: jest.fn().mockResolvedValue(undefined),
        sendPasswordResetEmail: sendPasswordResetEmail,
        sendWelcomeEmail: sendWelcomeEmail,
      })
      .compile();

    prisma = app.get(PrismaService);
    sendVerification = app.get(SendEmailVerificationUseCase);
    verifyEmail = app.get(VerifyEmailUseCase);
  });

  afterEach(async () => {
    if (!enabled) return;
    await app.close();
  });

  async function cleanUser(email = 'test@example.com') {
    await prisma.emailVerificationToken.deleteMany({ where: { user: { email } } });
    await prisma.user.deleteMany({ where: { email } });
  }

  async function createUser(email = 'test@example.com', username = 'integration-test') {
    return prisma.user.create({
      data: {
        username,
        email,
        passwordHash: 'argon2-hash',
        isVerified: false,
        isActive: true,
      },
    });
  }

  it('sends verification email and persists token in DB', async () => {
    if (!enabled) return;
    await cleanUser();
    const user = await createUser();

    const sendResult = await sendVerification.execute({ userId: user.id });
    expect(sendResult.sent).toBe(true);

    const tokenRecord = await prisma.emailVerificationToken.findFirst({
      where: { userId: user.id },
    });
    expect(tokenRecord).not.toBeNull();
    expect(tokenRecord!.consumedAt).toBeNull();
    expect(tokenRecord!.expiresAt.getTime()).toBeGreaterThan(Date.now());
  }, 30000);

  it('verifies email with known raw token, updates user and consumes token', async () => {
    if (!enabled) return;
    await cleanUser('verify@example.com');
    const user = await createUser('verify@example.com', 'verify-test');

    const RAW_TOKEN = 'b'.repeat(64);
    const TOKEN_HASH = hashToken(RAW_TOKEN);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: TOKEN_HASH,
        expiresAt,
      },
    });

    const result = await verifyEmail.execute({ token: RAW_TOKEN });
    expect(result.verified).toBe(true);

    const updatedUser = await prisma.user.findUnique({ where: { id: user.id } });
    expect(updatedUser!.isVerified).toBe(true);

    const consumed = await prisma.emailVerificationToken.findFirst({
      where: { userId: user.id },
    });
    expect(consumed!.consumedAt).not.toBeNull();

    expect(sendWelcomeEmail).toHaveBeenCalledWith(user.email, user.username);
  }, 30000);

  it('rejects second call with the same token', async () => {
    if (!enabled) return;
    await cleanUser('double@example.com');
    const user = await createUser('double@example.com', 'double-test');

    const RAW_TOKEN = 'c'.repeat(64);
    const TOKEN_HASH = hashToken(RAW_TOKEN);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: TOKEN_HASH,
        expiresAt,
      },
    });

    await verifyEmail.execute({ token: RAW_TOKEN });

    await expect(
      verifyEmail.execute({ token: RAW_TOKEN }),
    ).rejects.toThrow(UnauthorizedException);
  }, 30000);

  it('rejects expired token', async () => {
    if (!enabled) return;
    await cleanUser('expired@example.com');
    const user = await createUser('expired@example.com', 'expired-test');

    const RAW_TOKEN = 'd'.repeat(64);
    const TOKEN_HASH = hashToken(RAW_TOKEN);

    await prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: TOKEN_HASH,
        expiresAt: new Date('2020-01-01T00:00:00.000Z'),
      },
    });

    await expect(
      verifyEmail.execute({ token: RAW_TOKEN }),
    ).rejects.toThrow(UnauthorizedException);
  }, 30000);
});
