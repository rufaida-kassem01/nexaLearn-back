import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GetVideoPlaybackUrlUseCase } from './get-video-playback-url.use-case';
import { CourseAccessService } from '../../../courses/application/services/course-access.service';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { VideoAssetEntity } from '../../domain/entities/video-asset.entity';
import { VideoAssetStatus } from '../../domain/video-asset-status';
import { VideoAssetInvalidStateTransitionException } from '../../domain/exceptions/media.exceptions';

const LESSON_ID = 5001n;
const COURSE_ID = 101n;
const TTL = 14400;

// Lightweight stubs — the use case only reads these members / methods.
const publishedCourse = { id: COURSE_ID, instructorId: 900n, isPublished: () => true } as any;
const lesson = (over: Partial<{ isPreview: boolean; isPublished: boolean; contentUrl: string | null; durationSecs: number | null }> = {}) =>
  ({
    id: LESSON_ID,
    isPreview: false,
    isPublished: true,
    contentUrl: null,
    durationSecs: 100,
    ...over,
  }) as any;

describe('GetVideoPlaybackUrlUseCase', () => {
  let useCase: GetVideoPlaybackUrlUseCase;
  let courses: any;
  let enrollmentAccess: any;
  let accessContext: any;
  let videoAssets: any;
  let provider: any;
  let config: ConfigService;

  const readyAsset = (): VideoAssetEntity => {
    const a = VideoAssetEntity.create({ instructorId: 900n, courseId: COURSE_ID, lessonId: LESSON_ID });
    a.markTranscoding('mux_1');
    a.markReady('pb_ready', 200, 'https://img/t.jpg');
    return a;
  };
  const transcodingAsset = (): VideoAssetEntity => {
    const a = VideoAssetEntity.create({ instructorId: 900n, courseId: COURSE_ID, lessonId: LESSON_ID });
    a.markTranscoding('mux_1');
    return a;
  };

  beforeEach(() => {
    courses = {
      findLessonWithCourseByLessonId: jest
        .fn()
        .mockResolvedValue({ course: publishedCourse, lesson: lesson() }),
    };
    enrollmentAccess = { getEnrollmentStatus: jest.fn().mockResolvedValue(null) };
    // Build the context to mirror what AccessContextBuilder would produce.
    accessContext = {
      buildForCourse: jest.fn(async ({ userId, enrollmentStatus }) => ({
        viewerUserId: userId,
        isAdmin: false,
        isInstructorForCourse: false,
        hasEnrollment: enrollmentStatus != null,
        enrollmentIsActive: enrollmentStatus === EnrollmentStatus.ACTIVE,
      })),
    };
    videoAssets = { findByLessonId: jest.fn().mockResolvedValue(readyAsset()) };
    provider = { createSignedPlaybackToken: jest.fn().mockReturnValue('signed.jwt.token') };
    config = { get: jest.fn().mockReturnValue(String(TTL)) } as unknown as ConfigService;

    useCase = new GetVideoPlaybackUrlUseCase(
      courses,
      enrollmentAccess,
      accessContext,
      new CourseAccessService(), // real, pure logic
      videoAssets,
      provider,
      config,
    );
  });

  it('enrolled student + READY asset → signed playback url + metadata', async () => {
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(EnrollmentStatus.ACTIVE);

    const res = await useCase.execute({ lessonId: LESSON_ID, userId: 'student-1' });

    expect(res.playbackUrl).toBe('https://stream.mux.com/pb_ready.m3u8?token=signed.jwt.token');
    expect(res.playbackUrl).toContain('signed.jwt.token');
    expect(res.thumbnailUrl).toBe('https://img/t.jpg');
    expect(res.durationSecs).toBe(200);
    expect(res.expiresAt).toEqual(expect.any(String));
    expect(provider.createSignedPlaybackToken).toHaveBeenCalledWith('pb_ready', TTL);
  });

  it('non-enrolled student on a non-preview lesson → ForbiddenException', async () => {
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(null);

    await expect(
      useCase.execute({ lessonId: LESSON_ID, userId: 'student-1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(provider.createSignedPlaybackToken).not.toHaveBeenCalled();
  });

  it('guest on a preview lesson → returns a playback url (no enrollment needed)', async () => {
    courses.findLessonWithCourseByLessonId.mockResolvedValue({
      course: publishedCourse,
      lesson: lesson({ isPreview: true }),
    });

    const res = await useCase.execute({ lessonId: LESSON_ID, userId: null });

    expect(res.playbackUrl).toContain('signed.jwt.token');
  });

  it('guest on a non-preview lesson → ForbiddenException', async () => {
    const res = useCase.execute({ lessonId: LESSON_ID, userId: null });
    await expect(res).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('asset present but TRANSCODING (not READY) → throws invalid-state', async () => {
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(EnrollmentStatus.ACTIVE);
    videoAssets.findByLessonId.mockResolvedValue(transcodingAsset());

    await expect(
      useCase.execute({ lessonId: LESSON_ID, userId: 'student-1' }),
    ).rejects.toBeInstanceOf(VideoAssetInvalidStateTransitionException);
  });

  it('no managed asset → returns the legacy contentUrl, no token', async () => {
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(EnrollmentStatus.ACTIVE);
    courses.findLessonWithCourseByLessonId.mockResolvedValue({
      course: publishedCourse,
      lesson: lesson({ contentUrl: 'https://youtube.com/watch?v=abc' }),
    });
    videoAssets.findByLessonId.mockResolvedValue(null);

    const res = await useCase.execute({ lessonId: LESSON_ID, userId: 'student-1' });

    expect(res.playbackUrl).toBeNull();
    expect(res.legacyContentUrl).toBe('https://youtube.com/watch?v=abc');
    expect(provider.createSignedPlaybackToken).not.toHaveBeenCalled();
  });

  it('lesson not found → NotFoundException', async () => {
    courses.findLessonWithCourseByLessonId.mockResolvedValue(null);
    await expect(
      useCase.execute({ lessonId: LESSON_ID, userId: 'student-1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('signed token expiry is ~4h out (60s tolerance)', async () => {
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(EnrollmentStatus.ACTIVE);

    const before = Date.now();
    const res = await useCase.execute({ lessonId: LESSON_ID, userId: 'student-1' });
    const expiresMs = new Date(res.expiresAt!).getTime();

    const expected = before + TTL * 1000;
    expect(Math.abs(expiresMs - expected)).toBeLessThan(60_000);
  });
});
