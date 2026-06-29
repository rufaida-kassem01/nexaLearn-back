import { Test } from '@nestjs/testing';
import { PrismaModule } from '../../../../prisma/prisma.module';
import { PrismaService } from '../../../../prisma/prisma.service';
import { PrismaSessionRepository } from './prisma-session.repository';
import { execSync } from 'node:child_process';
import {
  startTestContainers,
  stopTestContainers,
} from '../../../../../test/testcontainers.env';

describe('PrismaSessionRepository (integration)', () => {
  let prisma: PrismaService;
  let repo: PrismaSessionRepository;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    execSync('npx prisma db push --skip-generate', { stdio: 'inherit' });
    execSync('npx prisma db seed', { stdio: 'inherit' });
    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [PrismaSessionRepository],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    repo = moduleRef.get(PrismaSessionRepository);
  });

  afterAll(async () => {
    if (enabled) await prisma.$disconnect();
    await stopTestContainers();
  });

  it('creates and revokes a session', async () => {
    if (!enabled) return;
    const user = await prisma.user.create({
      data: {
        username: 'int1_user',
        email: 'int1@example.com',
        passwordHash: 'x',
        userRoles: {
          create: {
            role: { connect: { name: 'STUDENT' } },
          },
        },
      },
    });
    const session = await repo.create({
      userId: user.id,
      refreshTokenHash: 'h1',
    });
    expect(session.userId).toBe(user.id);

    await repo.revokeSession(session.id, new Date());
    const found = await repo.findById(session.id);
    expect(found?.revokedAt).toBeTruthy();
  });
});
