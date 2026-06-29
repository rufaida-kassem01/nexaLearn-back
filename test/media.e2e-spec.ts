import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { GlobalExceptionFilter } from '../src/common/http/filters/global-exception.filter';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../src/auth/presentation/guards/optional-jwt-auth.guard';
import { InstructorRoleGuard } from '../src/instructor/presentation/guards/instructor-role.guard';
import { InstructorMediaController } from '../src/media/presentation/controllers/instructor-media.controller';
import { MediaWebhookController } from '../src/media/presentation/controllers/media-webhook.controller';
import { LessonPlaybackController } from '../src/media/presentation/controllers/lesson-playback.controller';
import { InitiateVideoUploadUseCase } from '../src/media/application/use-cases/initiate-video-upload.use-case';
import { AssignVideoToLessonUseCase } from '../src/media/application/use-cases/assign-video-to-lesson.use-case';
import { GetInstructorVideoAssetsUseCase } from '../src/media/application/use-cases/get-instructor-video-assets.use-case';
import { GetVideoPlaybackUrlUseCase } from '../src/media/application/use-cases/get-video-playback-url.use-case';
import { HandleMuxWebhookUseCase } from '../src/media/application/use-cases/handle-mux-webhook.use-case';
import { VIDEO_ASSET_REPOSITORY } from '../src/media/domain/repositories/video-asset.repository';

const INSTRUCTOR_ID = '900';

// e2e through HTTP + global exception filter. Use cases mocked; guards overridden.
// A request header `x-role` simulates the caller's role so we can exercise the
// instructor-vs-student authorization paths without a real JWT/DB.
describe('Media (e2e)', () => {
  let app: INestApplication;
  let initiate: { execute: jest.Mock };
  let assign: { execute: jest.Mock };
  let list: { execute: jest.Mock };
  let playback: { execute: jest.Mock };
  let webhook: { execute: jest.Mock };
  let repo: { findById: jest.Mock };

  beforeAll(async () => {
    initiate = { execute: jest.fn() };
    assign = { execute: jest.fn() };
    list = { execute: jest.fn() };
    playback = { execute: jest.fn() };
    webhook = { execute: jest.fn() };
    repo = { findById: jest.fn() };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      controllers: [
        InstructorMediaController,
        MediaWebhookController,
        LessonPlaybackController,
      ],
      providers: [
        { provide: InitiateVideoUploadUseCase, useValue: initiate },
        { provide: AssignVideoToLessonUseCase, useValue: assign },
        { provide: GetInstructorVideoAssetsUseCase, useValue: list },
        { provide: GetVideoPlaybackUrlUseCase, useValue: playback },
        { provide: HandleMuxWebhookUseCase, useValue: webhook },
        { provide: VIDEO_ASSET_REPOSITORY, useValue: repo },
      ],
    })
      // JwtAuthGuard: always authenticate as the instructor id.
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { sub: INSTRUCTOR_ID };
          return true;
        },
      })
      // InstructorRoleGuard: authenticate + enforce role via the x-role header.
      .overrideGuard(InstructorRoleGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          req.user = { sub: INSTRUCTOR_ID };
          return (req.headers['x-role'] ?? 'INSTRUCTOR') === 'INSTRUCTOR';
        },
      })
      // OptionalJwtAuthGuard: attach a user only when an Authorization header is present.
      .overrideGuard(OptionalJwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          const req = ctx.switchToHttp().getRequest();
          if (req.headers.authorization) req.user = { sub: 'student-1' };
          return true;
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => jest.clearAllMocks());

  it('POST /instructor/video-assets/upload-url with INSTRUCTOR → 201 + uploadUrl', async () => {
    initiate.execute.mockResolvedValue({
      assetId: 'asset-1',
      uploadUrl: 'https://upload.mux/abc',
      expiresAt: new Date().toISOString(),
    });

    const { body } = await request(app.getHttpServer())
      .post('/instructor/video-assets/upload-url')
      .set('x-role', 'INSTRUCTOR')
      .send({ courseId: '101', fileName: 'lecture.mp4' })
      .expect(201);

    expect(body.uploadUrl).toBe('https://upload.mux/abc');
    expect(body.assetId).toBe('asset-1');
  });

  it('POST /instructor/video-assets/upload-url with STUDENT → 403', async () => {
    const { body } = await request(app.getHttpServer())
      .post('/instructor/video-assets/upload-url')
      .set('x-role', 'STUDENT')
      .send({ courseId: '101', fileName: 'lecture.mp4' })
      .expect(403);

    expect(body.success).toBe(false);
    expect(initiate.execute).not.toHaveBeenCalled();
  });

  it('POST /media/mux-webhook with invalid signature → 400', async () => {
    webhook.execute.mockRejectedValue(new BadRequestException('Invalid webhook signature.'));

    const { body } = await request(app.getHttpServer())
      .post('/media/mux-webhook')
      .set('mux-signature', 'bad')
      .send({ id: 'e1', type: 'video.asset.ready' })
      .expect(400);

    expect(body.error.code).toBe('BAD_REQUEST');
  });

  it('GET /lessons/:id/playback without enrollment → 403', async () => {
    playback.execute.mockRejectedValue(new ForbiddenException('You do not have access to this lesson.'));

    const { body } = await request(app.getHttpServer())
      .get('/lessons/5001/playback')
      .set('authorization', 'Bearer student-token')
      .expect(403);

    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('GET /lessons/:id/playback for a preview lesson without auth → 200', async () => {
    playback.execute.mockResolvedValue({
      playbackUrl: 'https://stream.mux.com/pb.m3u8?token=signed.jwt.token',
      legacyContentUrl: null,
      thumbnailUrl: null,
      durationSecs: 120,
      expiresAt: new Date().toISOString(),
    });

    const { body } = await request(app.getHttpServer())
      .get('/lessons/5001/playback') // no Authorization header → guest
      .expect(200);

    expect(body.playbackUrl).toContain('signed.jwt.token');
    // Guest path: use case called with userId null.
    expect(playback.execute).toHaveBeenCalledWith({ lessonId: 5001n, userId: null });
  });

  it('POST /instructor/video-assets/:assetId/assign-to-lesson with a non-owner → 403', async () => {
    assign.execute.mockRejectedValue(new ForbiddenException('You do not own this video asset.'));

    const { body } = await request(app.getHttpServer())
      .post('/instructor/video-assets/asset-1/assign-to-lesson')
      .set('x-role', 'INSTRUCTOR')
      .send({ lessonId: '5001' })
      .expect(403);

    expect(body.error.code).toBe('FORBIDDEN');
  });
});
