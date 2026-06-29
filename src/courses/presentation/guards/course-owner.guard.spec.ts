import { ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { CourseOwnerGuard } from './course-owner.guard';

const mockUser = { sub: '999' };

function makeContext(overrides: {
  user?: object;
  courseId?: string;
} = {}): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        user: overrides.user ?? mockUser,
        params: { courseId: overrides.courseId ?? '101' },
      }),
    }),
  } as any;
}

describe(CourseOwnerGuard.name, () => {
  let prisma: {
    course: { findUnique: jest.Mock };
    userRole: { findFirst: jest.Mock };
    instructorProfile: { findFirst: jest.Mock };
  };
  let adminReader: { userHasAdminRole: jest.Mock };
  let guard: CourseOwnerGuard;

  beforeEach(() => {
    jest.spyOn(
      AuthGuard('jwt-access').prototype,
      'canActivate',
    ).mockResolvedValue(true);

    prisma = {
      course: { findUnique: jest.fn() },
      userRole: { findFirst: jest.fn() },
      instructorProfile: { findFirst: jest.fn() },
    };
    adminReader = { userHasAdminRole: jest.fn().mockResolvedValue(false) };
    guard = new CourseOwnerGuard(prisma as any, adminReader as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns true for ADMIN user regardless of ownership', async () => {
    adminReader.userHasAdminRole.mockResolvedValue(true);

    const result = await guard.canActivate(makeContext());

    expect(result).toBe(true);
    expect(prisma.course.findUnique).not.toHaveBeenCalled();
  });

  it('returns false when courseId param is missing', async () => {
    const result = await guard.canActivate(makeContext({ courseId: undefined }));

    expect(result).toBe(false);
  });

  it('returns false when course is not found', async () => {
    prisma.course.findUnique.mockResolvedValue(null);

    const result = await guard.canActivate(makeContext());

    expect(result).toBe(false);
  });

  it('returns true when user has INSTRUCTOR role', async () => {
    prisma.course.findUnique.mockResolvedValue({ id: BigInt(101) });
    prisma.userRole.findFirst.mockResolvedValue({ id: 'ur1' });

    const result = await guard.canActivate(makeContext());

    expect(result).toBe(true);
    expect(prisma.course.findUnique).toHaveBeenCalledWith({
      where: { id: BigInt(101) },
      select: { id: true },
    });
  });

  it('returns true when user has instructor profile but not INSTRUCTOR role', async () => {
    prisma.course.findUnique.mockResolvedValue({ id: BigInt(101) });
    prisma.userRole.findFirst.mockResolvedValue(null);
    prisma.instructorProfile.findFirst.mockResolvedValue({ id: 'ip1' });

    const result = await guard.canActivate(makeContext());

    expect(result).toBe(true);
  });

  it('returns false when course exists but user is not instructor', async () => {
    prisma.course.findUnique.mockResolvedValue({ id: BigInt(101) });
    prisma.userRole.findFirst.mockResolvedValue(null);
    prisma.instructorProfile.findFirst.mockResolvedValue(null);

    const result = await guard.canActivate(makeContext());

    expect(result).toBe(false);
  });

  it('returns false when JWT authentication fails', async () => {
    jest.spyOn(
      AuthGuard('jwt-access').prototype,
      'canActivate',
    ).mockResolvedValue(false);

    const result = await guard.canActivate(makeContext());

    expect(result).toBe(false);
  });

  it('returns false when courseId is not numeric', async () => {
    const result = await guard.canActivate(makeContext({ courseId: 'abc' }));

    expect(result).toBe(false);
  });
});
