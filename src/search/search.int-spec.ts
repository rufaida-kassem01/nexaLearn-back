import { Test, TestingModule } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../app.module';
import { OutboxProcessorService } from '../events/outbox-processor.service';
import { PrismaService } from '../prisma/prisma.service';
import { PublishCourseUseCase } from '../courses/application/use-cases/publish-course.use-case';
import { CourseSearchIndexRepository } from './domain/repositories/course-search-index.repository';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';

describe('Search projection flow (integration)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let publishCourse: PublishCourseUseCase;
  let outbox: OutboxProcessorService;
  let searchIndex: CourseSearchIndexRepository;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;

    execSync('npx prisma migrate deploy', { stdio: 'inherit' });
  }, 120000);

  afterAll(async () => {
    if (moduleRef) await moduleRef.close();
    await stopTestContainers();
  });

  beforeEach(async () => {
    if (!enabled) return;

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    prisma = moduleRef.get(PrismaService);
    publishCourse = moduleRef.get(PublishCourseUseCase);
    outbox = moduleRef.get(OutboxProcessorService);
    searchIndex = moduleRef.get(CourseSearchIndexRepository);

    await clean();
  });

  afterEach(async () => {
    if (!enabled) return;
    await clean();
    await moduleRef.close();
  });

  it('updates search index after course publish and enrollment activation', async () => {
    if (!enabled) return;

    const title = `NestJS Projection ${randomUUID()}`;
    const category = await prisma.searchCategory.create({
      data: {
        name: 'Backend',
        slug: `backend-${randomUUID()}`,
      },
    });
    await prisma.searchInstructor.create({
      data: {
        userId: 9001n,
        displayName: 'Projection Instructor',
      },
    });
    const course = await prisma.course.create({
      data: {
        instructorId: 9001n,
        categoryId: category.id,
        title,
        description: 'Projection-backed discovery course',
        language: 'en',
        level: 'BEGINNER',
        status: 'DRAFT',
        isFree: true,
        basePrice: 0,
      },
    });

    await publishCourse.execute(course.id);
    await outbox.tick();

    const searchResult = await searchIndex.search({ query: title, limit: 10 });
    expect(searchResult.total).toBeGreaterThanOrEqual(1);
    expect(searchResult.results.map((item) => item.courseId)).toContain(
      course.id.toString(),
    );

    await prisma.outboxEvent.create({
      data: {
        id: randomUUID(),
        eventName: 'enrollment.activated',
        payload: {
          id: randomUUID(),
          eventName: 'enrollment.activated',
          occurredAt: new Date().toISOString(),
          payload: {
            enrollmentId: randomUUID(),
            userId: randomUUID(),
            courseId: course.id.toString(),
          },
        },
      },
    });
    await outbox.tick();

    const updated = await prisma.courseSearchIndex.findUnique({
      where: { courseId: course.id },
    });
    expect(updated?.enrollmentCount).toBe(1);
  }, 120000);

  async function clean() {
    await prisma.projectionEventLedger.deleteMany();
    await prisma.processedEvent.deleteMany();
    await prisma.outboxEvent.deleteMany();
    await prisma.courseSearchIndex.deleteMany();
    await prisma.course.deleteMany();
    await prisma.searchCategory.deleteMany();
    await prisma.searchInstructor.deleteMany();
  }
});
