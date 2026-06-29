import { ExecutionContext, INestApplication, NotFoundException, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { GlobalExceptionFilter } from '../src/common/http/filters/global-exception.filter';
import { JwtAuthGuard } from '../src/auth/presentation/guards/jwt-auth.guard';
import { EnrollmentStatus } from '../src/enrollment/domain/enrollment-status';
import { ENROLLMENT_ACCESS_PORT } from '../src/enrollment/domain/repositories/tokens';
import { COURSE_REPOSITORY } from '../src/courses/domain/repositories/tokens';
import { AccessContextBuilder } from '../src/courses/application/services/access-context.builder';
import { CourseAccessService } from '../src/courses/application/services/course-access.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { CertificatesController } from '../src/certificates/presentation/certificates.controller';
import { PublicCertificatesController } from '../src/certificates/presentation/public-certificates.controller';
import { VerifyCertificateUseCase } from '../src/certificates/application/use-cases/verify-certificate.use-case';
import { GenerateCertificatePdfUseCase } from '../src/certificates/application/use-cases/generate-certificate-pdf.use-case';

const APP_URL = 'https://nexa.test';
const CURRENT_USER = 'user-1';
const COURSE_ID = '101';
const VALID_CODE = 'a'.repeat(64);

// e2e through the HTTP layer + global exception filter. Use cases / ports are
// mocked (fast, CI-portable); the ThrottlerGuard is real so we can assert 429s.
describe('Certificates (e2e)', () => {
  let app: INestApplication;
  let verify: { execute: jest.Mock };
  let pdf: { execute: jest.Mock };
  let prisma: any;
  let enrollmentAccess: any;
  let courses: any;
  let accessContext: any;
  let access: any;

  const publicView = {
    verificationCode: VALID_CODE,
    studentName: 'John Doe',
    courseName: 'NestJS Mastery',
    instructorName: 'Prof Smith',
    platformName: 'Nexa-Learn',
    issuedAt: '2026-06-01T00:00:00.000Z',
    verificationUrl: `${APP_URL}/certificates/${VALID_CODE}/verify`,
  };

  beforeAll(async () => {
    verify = { execute: jest.fn() };
    pdf = { execute: jest.fn() };
    prisma = { certificate: { findUnique: jest.fn() } };
    enrollmentAccess = { getEnrollmentStatus: jest.fn() };
    courses = { findById: jest.fn() };
    accessContext = { buildForCourse: jest.fn().mockResolvedValue({}) };
    access = { canAccessCourseContent: jest.fn().mockReturnValue(true) };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        // limit 20/60s matches the controller's @Throttle override.
        ThrottlerModule.forRoot({ throttlers: [{ limit: 20, ttl: 60000 }] }),
      ],
      controllers: [CertificatesController, PublicCertificatesController],
      providers: [
        { provide: VerifyCertificateUseCase, useValue: verify },
        { provide: GenerateCertificatePdfUseCase, useValue: pdf },
        { provide: PrismaService, useValue: prisma },
        { provide: COURSE_REPOSITORY, useValue: courses },
        { provide: ENROLLMENT_ACCESS_PORT, useValue: enrollmentAccess },
        { provide: AccessContextBuilder, useValue: accessContext },
        { provide: CourseAccessService, useValue: access },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(APP_URL) } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = { sub: CURRENT_USER };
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

  beforeEach(() => {
    jest.clearAllMocks();
    enrollmentAccess.getEnrollmentStatus.mockResolvedValue(EnrollmentStatus.ACTIVE);
    access.canAccessCourseContent.mockReturnValue(true);
    courses.findById.mockResolvedValue({ id: BigInt(COURSE_ID), title: 'NestJS Mastery' });
  });

  describe('GET /certificates/:code/verify (public)', () => {
    it('200 — valid code returns the public view without internal ids', async () => {
      verify.execute.mockResolvedValue(publicView);

      const { body } = await request(app.getHttpServer())
        .get(`/certificates/${VALID_CODE}/verify`)
        .expect(200);

      expect(body).toMatchObject({
        verificationCode: VALID_CODE,
        studentName: 'John Doe',
        courseName: 'NestJS Mastery',
        instructorName: 'Prof Smith',
      });
      expect(body).not.toHaveProperty('userId');
      expect(body).not.toHaveProperty('id');
      expect(body).not.toHaveProperty('courseId');
    });

    it('404 — unknown code maps to NOT_FOUND', async () => {
      verify.execute.mockResolvedValue(null);

      const { body } = await request(app.getHttpServer())
        .get(`/certificates/${'f'.repeat(64)}/verify`)
        .expect(404);

      expect(body.success).toBe(false);
      expect(body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('GET /certificates/:code/pdf (public)', () => {
    it('200 — valid code returns PDF bytes', async () => {
      pdf.execute.mockResolvedValue({
        cached: false,
        buffer: Buffer.from('fake-pdf-content'),
        mimeType: 'application/pdf',
        filename: `certificate-${VALID_CODE}.pdf`,
      });

      const res = await request(app.getHttpServer())
        .get(`/certificates/${VALID_CODE}/pdf`)
        .expect(200);

      expect(res.headers['content-type']).toContain('application/pdf');
      expect(res.headers['content-disposition']).toContain(
        `certificate-${VALID_CODE}.pdf`,
      );
      expect(res.body).toBeInstanceOf(Buffer);
      expect(res.body.length).toBeGreaterThan(0);
    });

    it('404 — unknown code', async () => {
      pdf.execute.mockRejectedValue(new NotFoundException('Certificate not found.'));

      const { body } = await request(app.getHttpServer())
        .get(`/certificates/${'e'.repeat(64)}/pdf`)
        .expect(404);

      expect(body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('GET /courses/:courseId/certificate (authenticated)', () => {
    it('200 — enrolled + completed returns the full view', async () => {
      prisma.certificate.findUnique.mockResolvedValue({
        id: 'cert-1',
        userId: CURRENT_USER,
        courseId: BigInt(COURSE_ID),
        issuedAt: new Date('2026-06-01T00:00:00.000Z'),
        certificateUrl: `${APP_URL}/old`,
        verificationCode: VALID_CODE,
        pdfUrl: null,
        studentName: 'John Doe',
        courseName: 'NestJS Mastery',
        instructorName: 'Prof Smith',
      });

      const { body } = await request(app.getHttpServer())
        .get(`/courses/${COURSE_ID}/certificate`)
        .expect(200);

      expect(body).toMatchObject({
        verificationCode: VALID_CODE,
        verificationUrl: `${APP_URL}/certificates/${VALID_CODE}/verify`,
        studentName: 'John Doe',
        courseName: 'NestJS Mastery',
        instructorName: 'Prof Smith',
        certificateUrl: `${APP_URL}/certificates/${VALID_CODE}/verify`,
      });
    });

    it('403 — authenticated but not enrolled', async () => {
      enrollmentAccess.getEnrollmentStatus.mockResolvedValue(EnrollmentStatus.PENDING);

      const { body } = await request(app.getHttpServer())
        .get(`/courses/${COURSE_ID}/certificate`)
        .expect(403);

      expect(body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('rate limiting', () => {
    it('429 — public verify endpoint throttles bursts', async () => {
      verify.execute.mockResolvedValue(publicView);
      const server = app.getHttpServer();

      let throttled = false;
      // limit is 20/min; the 21st request from the same IP should be blocked.
      for (let i = 0; i < 25; i++) {
        const res = await request(server).get(`/certificates/${VALID_CODE}/verify`);
        if (res.status === 429) {
          throttled = true;
          break;
        }
      }
      expect(throttled).toBe(true);
    });
  });
});
