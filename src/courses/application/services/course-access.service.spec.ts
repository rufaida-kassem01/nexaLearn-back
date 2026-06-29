import { CourseAccessService } from './course-access.service';
import type { CourseAccessContext } from './access-context.types';
import {
  CourseEntity,
  CourseLevel,
  CourseStatus,
} from '../../domain/entities/course.entity';
import { LessonContentType, LessonEntity } from '../../domain/entities/lesson.entity';
describe('CourseAccessService', () => {
  const svc = new CourseAccessService();

  const publishedCourse = (instructorId: bigint) =>
    new CourseEntity({
      id: 1n,
      instructorId,
      categoryId: null,
      title: 'C',
      subtitle: null,
      description: null,
      language: 'en',
      level: CourseLevel.ALL_LEVELS,
      thumbnailUrl: null,
      previewVideoUrl: null,
      status: CourseStatus.PUBLISHED,
      isFree: true,
      basePrice: 0,
      ratingAvg: 0,
      totalEnrollments: 0,
      isDeleted: false,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      modules: [],
      loadedScopes: [],
    });

  const draftCourse = (instructorId: bigint) =>
    new CourseEntity({
      ...publishedCourse(instructorId),
      status: CourseStatus.DRAFT,
    });

  const lesson = (overrides: Partial<ConstructorParameters<typeof LessonEntity>[0]>) =>
    new LessonEntity({
      id: 10n,
      moduleId: 2n,
      title: 'L',
      contentType: LessonContentType.VIDEO,
      contentUrl: 'https://example.com/v.mp4',
      durationSecs: 1,
      orderIndex: 1,
      isPreview: false,
      isPublished: true,
      isDeleted: false,
      transcript: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    });

  const adminContext = (): CourseAccessContext => ({
    viewerUserId: 'any',
    isAdmin: true,
    isInstructorForCourse: false,
    hasEnrollment: false,
    enrollmentIsActive: false,
  });

  const studentContext = (active: boolean): CourseAccessContext => ({
    viewerUserId: 'student-1',
    isAdmin: false,
    isInstructorForCourse: false,
    hasEnrollment: true,
    enrollmentIsActive: active,
  });

  it('admin has full access on draft course unpublished lesson', () => {
    const c = draftCourse(99n);
    const l = lesson({ isPublished: false, isPreview: false });
    expect(
      svc.canAccessLesson({
        context: adminContext(),
        course: c,
        lesson: l,
      }),
    ).toBe(true);
  });

  it('instructor (owner) has full access on draft', () => {
    const c = draftCourse(42n);
    const ctx: CourseAccessContext = {
      viewerUserId: '42',
      isAdmin: false,
      isInstructorForCourse: true,
      hasEnrollment: false,
      enrollmentIsActive: false,
    };
    const l = lesson({ isPublished: false });
    expect(svc.canAccessLesson({ context: ctx, course: c, lesson: l })).toBe(true);
  });

  it('unpublished course denies student', () => {
    const c = draftCourse(42n);
    const l = lesson({ isPublished: true, isPreview: true });
    expect(
      svc.canAccessLesson({
        context: studentContext(true),
        course: c,
        lesson: l,
      }),
    ).toBe(false);
  });

  it('preview lesson on published course allows guest context', () => {
    const c = publishedCourse(42n);
    const l = lesson({ isPreview: true, isPublished: false });
    const guest: CourseAccessContext = {
      viewerUserId: null,
      isAdmin: false,
      isInstructorForCourse: false,
      hasEnrollment: false,
      enrollmentIsActive: false,
    };
    expect(svc.canAccessLesson({ context: guest, course: c, lesson: l })).toBe(true);
  });

  it('non-preview unpublished lesson denies guest', () => {
    const c = publishedCourse(42n);
    const l = lesson({ isPreview: false, isPublished: false });
    const guest: CourseAccessContext = {
      viewerUserId: null,
      isAdmin: false,
      isInstructorForCourse: false,
      hasEnrollment: false,
      enrollmentIsActive: false,
    };
    expect(svc.canAccessLesson({ context: guest, course: c, lesson: l })).toBe(false);
  });

  it('PENDING enrollment does not unlock paid lessons', () => {
    const c = publishedCourse(42n);
    const l = lesson({ isPublished: true, isPreview: false });
    const pending: CourseAccessContext = {
      viewerUserId: 'student-1',
      isAdmin: false,
      isInstructorForCourse: false,
      hasEnrollment: true,
      enrollmentIsActive: false,
    };
    expect(svc.canAccessLesson({ context: pending, course: c, lesson: l })).toBe(false);
  });

  it('ACTIVE enrollment allows published lesson', () => {
    const c = publishedCourse(42n);
    const l = lesson({ isPublished: true, isPreview: false });
    expect(
      svc.canAccessLesson({
        context: studentContext(true),
        course: c,
        lesson: l,
      }),
    ).toBe(true);
  });

  it('REFUNDED enrollment entity implies inactive context', () => {
    const c = publishedCourse(42n);
    const l = lesson({ isPublished: true, isPreview: false });
    expect(
      svc.canAccessLesson({
        context: studentContext(false),
        course: c,
        lesson: l,
      }),
    ).toBe(false);
  });

  it('canAccessCourseContent: student denied on draft', () => {
    const c = draftCourse(42n);
    expect(
      svc.canAccessCourseContent({
        context: studentContext(true),
        course: c,
      }),
    ).toBe(false);
  });

  it('canAccessCourseContent: guest allowed on published', () => {
    const c = publishedCourse(42n);
    const guest: CourseAccessContext = {
      viewerUserId: null,
      isAdmin: false,
      isInstructorForCourse: false,
      hasEnrollment: false,
      enrollmentIsActive: false,
    };
    expect(svc.canAccessCourseContent({ context: guest, course: c })).toBe(true);
  });

  it('isStaffViewer identifies instructor context', () => {
    const c = publishedCourse(7n);
    const ctx: CourseAccessContext = {
      viewerUserId: '7',
      isAdmin: false,
      isInstructorForCourse: true,
      hasEnrollment: false,
      enrollmentIsActive: false,
    };
    expect(svc.isStaffViewer(ctx, c)).toBe(true);
    expect(
      svc.isStaffViewer(
        {
          viewerUserId: '8',
          isAdmin: false,
          isInstructorForCourse: false,
          hasEnrollment: false,
          enrollmentIsActive: false,
        },
        c,
      ),
    ).toBe(false);
  });
});
