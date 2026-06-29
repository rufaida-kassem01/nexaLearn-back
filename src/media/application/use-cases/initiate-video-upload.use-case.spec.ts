import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InitiateVideoUploadUseCase } from './initiate-video-upload.use-case';
import { VideoAssetUploadNotAllowedException } from '../../domain/exceptions/media.exceptions';
import { VideoAssetEntity } from '../../domain/entities/video-asset.entity';
import { VideoAssetStatus } from '../../domain/video-asset-status';

const INSTRUCTOR_ID = 900n;
const COURSE_ID = 101n;
const LESSON_ID = 5001n;

describe('InitiateVideoUploadUseCase', () => {
  let useCase: InitiateVideoUploadUseCase;
  let videoAssets: any;
  let courses: any;
  let provider: any;
  let outbox: { publish: jest.Mock };
  let config: ConfigService;
  let tx: any;

  const assetIn = (status: VideoAssetStatus, lessonId: bigint): VideoAssetEntity => {
    const a = VideoAssetEntity.create({ instructorId: INSTRUCTOR_ID, courseId: COURSE_ID, lessonId });
    if (status === VideoAssetStatus.TRANSCODING) a.markTranscoding('x');
    if (status === VideoAssetStatus.READY) {
      a.markTranscoding('x');
      a.markReady('pb', 1, null);
    }
    if (status === VideoAssetStatus.FAILED) a.markFailed('upload_timeout');
    return a;
  };

  beforeEach(() => {
    tx = {};
    videoAssets = {
      findByLessonId: jest.fn().mockResolvedValue(null),
      create: jest.fn(async (a: VideoAssetEntity) => a),
      runInTransaction: jest.fn((work: any) => work(tx)),
    };
    courses = {
      findById: jest.fn().mockResolvedValue({ id: COURSE_ID, instructorId: INSTRUCTOR_ID }),
    };
    provider = {
      createDirectUpload: jest.fn().mockResolvedValue({
        uploadId: 'mux_upload_1',
        uploadUrl: 'https://upload.mux/abc',
      }),
    };
    outbox = { publish: jest.fn().mockResolvedValue(undefined) };
    config = { get: jest.fn().mockReturnValue('https://nexa.test') } as unknown as ConfigService;

    useCase = new InitiateVideoUploadUseCase(
      videoAssets,
      courses,
      provider,
      outbox as any,
      config,
    );
  });

  it('happy path: creates the asset, returns upload info, publishes the initiated event', async () => {
    const result = await useCase.execute({
      instructorId: INSTRUCTOR_ID,
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      fileName: 'lecture.mp4',
    });

    expect(result.assetId).toEqual(expect.any(String));
    expect(result.uploadUrl).toBe('https://upload.mux/abc');
    expect(result.expiresAt).toEqual(expect.any(String));

    const created = videoAssets.create.mock.calls[0][0] as VideoAssetEntity;
    expect(created.status).toBe(VideoAssetStatus.AWAITING_UPLOAD);
    expect(created.uploadId).toBe('mux_upload_1');

    expect(outbox.publish).toHaveBeenCalledTimes(1);
    const [txArg, event] = outbox.publish.mock.calls[0];
    expect(txArg).toBe(tx);
    expect(event.eventName).toBe('media.video.upload_initiated');
  });

  it('throws when the lesson already has a READY asset', async () => {
    videoAssets.findByLessonId.mockResolvedValue(assetIn(VideoAssetStatus.READY, LESSON_ID));

    await expect(
      useCase.execute({ instructorId: INSTRUCTOR_ID, courseId: COURSE_ID, lessonId: LESSON_ID, fileName: 'f.mp4' }),
    ).rejects.toBeInstanceOf(VideoAssetUploadNotAllowedException);
    expect(provider.createDirectUpload).not.toHaveBeenCalled();
  });

  it('throws when the lesson already has a TRANSCODING asset', async () => {
    videoAssets.findByLessonId.mockResolvedValue(assetIn(VideoAssetStatus.TRANSCODING, LESSON_ID));

    await expect(
      useCase.execute({ instructorId: INSTRUCTOR_ID, courseId: COURSE_ID, lessonId: LESSON_ID, fileName: 'f.mp4' }),
    ).rejects.toBeInstanceOf(VideoAssetUploadNotAllowedException);
  });

  it('allows retry when the existing lesson asset is FAILED', async () => {
    videoAssets.findByLessonId.mockResolvedValue(assetIn(VideoAssetStatus.FAILED, LESSON_ID));

    const result = await useCase.execute({
      instructorId: INSTRUCTOR_ID,
      courseId: COURSE_ID,
      lessonId: LESSON_ID,
      fileName: 'retry.mp4',
    });

    expect(result.uploadUrl).toBe('https://upload.mux/abc');
    expect(videoAssets.create).toHaveBeenCalledTimes(1);
  });

  it('throws ForbiddenException when the instructor does not own the course', async () => {
    courses.findById.mockResolvedValue({ id: COURSE_ID, instructorId: 999n });

    await expect(
      useCase.execute({ instructorId: INSTRUCTOR_ID, courseId: COURSE_ID, fileName: 'f.mp4' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(provider.createDirectUpload).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when the course does not exist', async () => {
    courses.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({ instructorId: INSTRUCTOR_ID, courseId: COURSE_ID, fileName: 'f.mp4' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
