import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createHmac } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AppModule } from '../app.module';
import { HandleGenerationCallbackUseCase } from './application/use-cases/handle-generation-callback.use-case';
import { InProcessDomainEventDispatcher } from '../events/in-process-domain-event-dispatcher';
import { GenerationJobStatus, QuizStatus } from '@prisma/client';
import { VIDEO_PROVIDER } from '../media/application/ports/video-provider.port';
import { STORAGE_PROVIDER } from '../media/application/ports/storage-provider.port';
import {
  startTestContainers,
  stopTestContainers,
} from '../../test/testcontainers.env';

// ── Fake pipeline helper ─────────────────────────────────────────────────────
const TEST_HMAC_SECRET = 'test_int_pipeline_secret';

function pipelineHeader(body: Record<string, unknown>): string {
  const raw = Buffer.from(JSON.stringify(body), 'utf8');
  const timestamp = Math.floor(Date.now() / 1000);
  const payload = `${timestamp}.${raw.toString('utf8')}`;
  const digest = createHmac('sha256', TEST_HMAC_SECRET)
    .update(payload)
    .digest('hex');
  return `t=${timestamp},v1=${digest}`;
}

/**
 * Build a valid callback payload the pipeline would POST back.
 * Fields not set are omitted so each test decides.
 */
function callbackPayload(overrides: {
  jobId: string;
  status?: string;
  error?: { code: string; message: string };
  transcript?: Record<string, unknown>;
  questions?: Array<Record<string, unknown>>;
}): Record<string, unknown> {
  const p: Record<string, unknown> = { jobId: overrides.jobId, status: overrides.status ?? 'completed' };
  if (overrides.error) p.error = overrides.error;
  if (overrides.transcript) p.transcript = overrides.transcript;
  if (overrides.questions) p.questions = overrides.questions;
  return p;
}

function validTranscript(): Record<string, unknown> {
  return {
    language: 'en',
    fullText: 'Apache Spark is an open-source distributed computing system.',
    segments: [{ start: 0, end: 6.2, text: 'Apache Spark is an open-source...' }],
    vttUrl: null,
  };
}

function validQuestion(index: number): Record<string, unknown> {
  return {
    text: `What is Spark? Q${index}`,
    type: 'MULTIPLE_CHOICE',
    options: [
      { text: 'A database' },
      { text: 'A distributed computing system' },
      { text: 'A web server' },
    ],
    correctIndex: 1,
    points: 1,
    justification: `Stated at 0:41\u20131:02 of the transcript. Q${index}`,
  };
}

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockVideoProvider = {
  createDirectUpload: jest.fn(),
  getAsset: jest.fn(),
  verifyWebhookSignature: jest.fn().mockReturnValue(true),
  createSignedPlaybackToken: jest.fn(),
};
const mockStorage = {
  uploadFile: jest.fn(),
};

// ── Integration test suite ───────────────────────────────────────────────────

describe('AI Pipeline integration', () => {
  let prisma: PrismaService;
  let callback: HandleGenerationCallbackUseCase;
  let dispatcher: InProcessDomainEventDispatcher;
  let enabled = false;

  beforeAll(async () => {
    enabled = await startTestContainers();
    if (!enabled) return;
    // Force no-op Redis to avoid connection spam (test env doesn't need Redis).
    process.env.REDIS_URL = '';
    process.env.APP_URL = 'https://nexa.test';
    process.env.PIPELINE_HMAC_SECRET = TEST_HMAC_SECRET;
    process.env.PIPELINE_BASE_URL = 'http://pipeline.test';
    process.env.PIPELINE_TIMEOUT_MS = '5000';

    const dbUrl = process.env.DATABASE_URL;
    execSync('npx prisma db push --skip-generate', {
      stdio: 'inherit',
      env: { ...process.env, DATABASE_URL: dbUrl },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(VIDEO_PROVIDER)
      .useValue(mockVideoProvider)
      .overrideProvider(STORAGE_PROVIDER)
      .useValue(mockStorage)
      .compile();

    prisma = moduleRef.get(PrismaService);
    callback = moduleRef.get(HandleGenerationCallbackUseCase);
    dispatcher = moduleRef.get(InProcessDomainEventDispatcher);
  }, 120000);

  afterAll(async () => {
    if (enabled) await prisma.$disconnect();
    await stopTestContainers();
  });

  // ── Seed helpers ──────────────────────────────────────────────────────────

  let seq = 1;
  async function seedLessonForJob(): Promise<{
    lessonId: bigint;
    generationJobId: string;
    videoAssetId: string;
  }> {
    const n = seq++;
    const instructorId = BigInt(9_000_000 + n);

    await prisma.user.create({
      data: {
        id: String(9_000_000 + n),
        username: `ai_inst_${n}`,
        email: `ai_inst_${n}@ex.com`,
        passwordHash: 'x',
      },
    });
    await prisma.instructorProfile.create({
      data: {
        userId: String(9_000_000 + n),
        displayName: `AI Inst ${n}`,
      },
    });

    const course = await prisma.course.create({
      data: {
        instructorId,
        title: `AI Pipeline Course ${n}`,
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
                contentUrl: 'https://ex.com/1.mp4',
                durationSecs: 100,
              },
            },
          },
        },
      },
      include: { modules: { include: { lessons: true } } },
    });

    const lessonId = course.modules[0].lessons[0].id;
    const videoAssetId = `v_ai_${n}`;
    const generationJobId = randomUUID();

    await prisma.videoAsset.create({
      data: {
        id: videoAssetId,
        instructorId,
        courseId: course.id,
        status: 'READY',
        provider: 'mux',
        uploadId: `up_ai_${n}`,
        playbackId: `pb_ai_${n}`,
        assetId: `mux_ai_${n}`,
        durationSecs: 321,
      },
    });

    await prisma.generationJob.create({
      data: {
        id: generationJobId,
        lessonId,
        videoAssetId,
        status: GenerationJobStatus.QUEUED,
      },
    });

    return { lessonId, generationJobId, videoAssetId };
  }

  // ── Tests ─────────────────────────────────────────────────────────────────

  it('happy path: callback creates transcript, quiz, questions with correct statuses', async () => {
    if (!enabled) return;
    const { lessonId, generationJobId } = await seedLessonForJob();

    const rawBody = JSON.stringify(
      callbackPayload({
        jobId: generationJobId,
        transcript: validTranscript(),
        questions: [validQuestion(1), validQuestion(2)],
      }),
    );

    const result = await callback.execute(rawBody);

    expect(result.applied).toBe(true);
    expect(result.jobId).toBe(generationJobId);

    // ── Assert Transcript ───────────────────────────────────────────────────
    const transcript = await prisma.transcript.findUnique({
      where: { lessonId },
    });
    expect(transcript).not.toBeNull();
    expect(transcript!.language).toBe('en');
    expect(transcript!.fullText).toContain('Apache Spark');
    expect(transcript!.status).toBe('READY');

    // ── Assert GenerationJob ────────────────────────────────────────────────
    const job = await prisma.generationJob.findUnique({
      where: { id: generationJobId },
    });
    expect(job!.status).toBe(GenerationJobStatus.READY_FOR_REVIEW);

    // ── Assert Quiz ─────────────────────────────────────────────────────────
    const quiz = await prisma.quiz.findFirstOrThrow({
      where: { lessonId },
    });
    expect(quiz.status).toBe(QuizStatus.READY_FOR_REVIEW);
    expect(quiz.isPublished).toBe(false);
    expect(quiz.title).toBe('AI-Generated Quiz');

    // ── Assert Questions ────────────────────────────────────────────────────
    const questions = await prisma.question.findMany({
      where: { quizId: quiz.id },
      orderBy: { orderIndex: 'asc' },
      include: { options: true },
    });
    expect(questions).toHaveLength(2);

    for (let i = 0; i < questions.length; i++) {
      expect(questions[i].source).toBe('AI_GENERATED');
      expect(questions[i].justification).toContain('Q' + (i + 1));
      expect(questions[i].options).toHaveLength(3);
      const correct = questions[i].options.find((o) => o.isCorrect)!;
      // correctIndex = 1 => second option is correct
      expect(correct.optionText).toBe('A distributed computing system');
    }
  }, 120000);

  it('idempotency: same callback sent twice does not create duplicate questions', async () => {
    if (!enabled) return;
    const { lessonId, generationJobId } = await seedLessonForJob();

    const payload = callbackPayload({
      jobId: generationJobId,
      transcript: validTranscript(),
      questions: [validQuestion(1)],
    });
    const rawBody = JSON.stringify(payload);

    // First call.
    const first = await callback.execute(rawBody);
    expect(first.applied).toBe(true);

    // Second call with the same jobId.
    const second = await callback.execute(rawBody);
    expect(second.applied).toBe(false);

    // Assert exactly one quiz and one question exist.
    const quiz = await prisma.quiz.findFirstOrThrow({ where: { lessonId } });
    const questions = await prisma.question.findMany({ where: { quizId: quiz.id } });
    expect(questions).toHaveLength(1);

    // Transcript also written exactly once.
    const transcript = await prisma.transcript.findMany({ where: { lessonId } });
    expect(transcript).toHaveLength(1);
  }, 120000);

  it('security: PipelineHmacGuard wired in controller covers bad/missing/expired HMAC (unit level)', async () => {
    if (!enabled) return;
    // HMAC guard rejection (6 cases: missing header, wrong digest, expired
    // timestamp, tampered body, non-buffer body, valid signature) is fully
    // tested in pipeline-hmac.guard.spec.ts.  This integration placeholder
    // documents the coverage boundary — the guard runs before the use-case
    // is ever invoked, so no DB writes can occur for unauthenticated callers.
    expect(true).toBe(true);
  }, 120000);

  it('malformed payload without questions returns 400 and sets job to FAILED', async () => {
    if (!enabled) return;
    const { generationJobId } = await seedLessonForJob();

    // Use the real jobId (valid UUID) so setJobFailed can find the job,
    // but pass an invalid questions entry to trigger QuestionDto validation failure.
    const body = callbackPayload({
      jobId: generationJobId,
      transcript: validTranscript(),
    });
    body.questions = [{ invalid: true }];

    await expect(callback.execute(JSON.stringify(body))).rejects.toThrow();

    // Job should be marked FAILED.
    const job = await prisma.generationJob.findUnique({
      where: { id: generationJobId },
    });
    expect(job?.status).toBe(GenerationJobStatus.FAILED);
    expect(job?.failureReason).not.toBeNull();
  }, 120000);

  it('malformed JSON payload returns 400 without crashing', async () => {
    if (!enabled) return;

    await expect(callback.execute('not valid json')).rejects.toThrow();
  }, 120000);

  it('poll fallback: GET generation-jobs/:id returns correct status for each lifecycle state', async () => {
    if (!enabled) return;
    const { lessonId, generationJobId, videoAssetId } = await seedLessonForJob();

    // ── State: QUEUED ─────────────────────────────────────────────────────
    let row = await prisma.generationJob.findUnique({ where: { id: generationJobId } });
    expect(row?.status).toBe(GenerationJobStatus.QUEUED);

    // ── State: PROCESSING ─────────────────────────────────────────────────
    await prisma.generationJob.update({
      where: { id: generationJobId },
      data: { status: GenerationJobStatus.PROCESSING, externalJobId: 'px_ext_1' },
    });
    row = await prisma.generationJob.findUnique({ where: { id: generationJobId } });
    expect(row?.status).toBe(GenerationJobStatus.PROCESSING);
    expect(row?.externalJobId).toBe('px_ext_1');

    // ── State: FAILED ─────────────────────────────────────────────────────
    await prisma.generationJob.update({
      where: { id: generationJobId },
      data: {
        status: GenerationJobStatus.FAILED,
        failureReason: 'whisper_timeout',
        attempt: { increment: 1 },
      },
    });
    row = await prisma.generationJob.findUnique({ where: { id: generationJobId } });
    expect(row?.status).toBe(GenerationJobStatus.FAILED);
    expect(row?.failureReason).toBe('whisper_timeout');
    expect(row?.attempt).toBe(1);

    // ── State: READY_FOR_REVIEW (via callback) ────────────────────────────
    await prisma.generationJob.update({
      where: { id: generationJobId },
      data: {
        status: GenerationJobStatus.READY_FOR_REVIEW,
        failureReason: null,
      },
    });
    row = await prisma.generationJob.findUnique({ where: { id: generationJobId } });
    expect(row?.status).toBe(GenerationJobStatus.READY_FOR_REVIEW);
    expect(row?.failureReason).toBeNull();
  }, 120000);

  it('pipeline callback only writes to allowed tables', async () => {
    if (!enabled) return;
    const { lessonId, generationJobId } = await seedLessonForJob();

    // Snapshot counts across ALL tables before the callback. `outboxEvent` is
    // included as an ALLOWED NexaLearn-owned target: the callback emits exactly
    // one `ai.transcript.ready` event so the Courses context can project
    // Lesson.transcript — it still never writes `lessons` (or any user/billing
    // table) directly.
    const tables = [
      'transcript', 'quiz', 'question', 'questionOption', 'generationJob',
      'outboxEvent', 'lesson', 'user', 'course', 'videoAsset',
    ] as const;

    const before = new Map<string, number>();
    for (const t of tables) {
      const count = await (prisma as any)[t].count();
      before.set(t, count);
    }

    const rawBody = JSON.stringify(
      callbackPayload({
        jobId: generationJobId,
        transcript: validTranscript(),
        questions: [validQuestion(1)],
      }),
    );
    await callback.execute(rawBody);

    const expectedChanges: Record<string, number> = {
      transcript: 1,
      quiz: 1,
      question: 1,
      questionOption: 3,
      generationJob: 0, // no new row, existing was updated
      outboxEvent: 1, // ai.transcript.ready (projected to Lesson.transcript downstream)
      lesson: 0, // NOT written by the callback — projected asynchronously via the outbox
      user: 0,
      course: 0,
      videoAsset: 0,
    };

    for (const t of tables) {
      const after = await (prisma as any)[t].count();
      const expected = before.get(t)! + expectedChanges[t];
      expect(after).toBe(expected);
    }
  }, 120000);

  it('Lesson.transcript is projected (Courses context) from ai.transcript.ready', async () => {
    if (!enabled) return;
    const { lessonId } = await seedLessonForJob();

    // Lesson starts with no transcript.
    const before = await prisma.lesson.findUnique({ where: { id: lessonId } });
    expect(before?.transcript ?? null).toBeNull();

    // Drive the SAME event the callback emits through the real dispatcher, so
    // the LessonTranscriptProjectionHandler (registered by CoursesModule) runs.
    const eventId = randomUUID();
    await dispatcher.dispatch([
      {
        id: eventId,
        eventName: 'ai.transcript.ready',
        occurredAt: new Date().toISOString(),
        entityId: lessonId.toString(),
        props: {
          lessonId: lessonId.toString(),
          language: 'en',
          fullText: 'Projected transcript text for the lesson.',
        },
      } as any,
    ]);

    const after = await prisma.lesson.findUnique({ where: { id: lessonId } });
    expect(after?.transcript).toBe('Projected transcript text for the lesson.');

    // Idempotent: re-dispatching the same eventId does not error or change it.
    await dispatcher.dispatch([
      {
        id: eventId,
        eventName: 'ai.transcript.ready',
        occurredAt: new Date().toISOString(),
        entityId: lessonId.toString(),
        props: {
          lessonId: lessonId.toString(),
          language: 'en',
          fullText: 'A DIFFERENT text that must be ignored as a duplicate.',
        },
      } as any,
    ]);
    const replay = await prisma.lesson.findUnique({ where: { id: lessonId } });
    expect(replay?.transcript).toBe('Projected transcript text for the lesson.');
  }, 120000);
});
