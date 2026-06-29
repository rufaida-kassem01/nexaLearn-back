import { BadRequestException, Controller, ForbiddenException, Get, NotFoundException, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../../auth/presentation/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { CourseRepository } from '../../courses/domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../courses/domain/repositories/tokens';
import { Inject } from '@nestjs/common';
import { EnrollmentAccessPort } from '../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../enrollment/domain/repositories/tokens';
import { EnrollmentStatus } from '../../enrollment/domain/enrollment-status';
import { AccessContextBuilder } from '../../courses/application/services/access-context.builder';
import { CourseAccessService } from '../../courses/application/services/course-access.service';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import { CertificateResponseDto } from './certificate.dto';
import { CertificateFullView } from '../domain/certificate.types';

@ApiTags('Certificates')
@ApiBearerAuth('bearer')
@Controller('courses')
@UseGuards(JwtAuthGuard)
export class CertificatesController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(COURSE_REPOSITORY) private readonly courses: CourseRepository,
    @Inject(ENROLLMENT_ACCESS_PORT) private readonly enrollmentAccess: EnrollmentAccessPort,
    private readonly accessContext: AccessContextBuilder,
    private readonly access: CourseAccessService,
    private readonly config: ConfigService,
  ) {}

  @Get(':courseId/certificate')
  @ApiOperation({ summary: 'Get course completion certificate' })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiOkResponse({
    type: CertificateResponseDto,
  })
  @ApiNotFoundResponse({ description: 'Certificate not found.' })
  @ApiForbiddenResponse({ description: 'Access denied.' })
  @ApiUnauthorizedResponse({ description: 'Unauthorized.', type: ApiBaseErrorDto })
  async getCertificate(
    @Param('courseId') courseIdRaw: string,
    @CurrentUser() user: { sub: string },
  ): Promise<CertificateFullView> {
    const courseId = this.parseBigIntId(courseIdRaw, 'courseId');
    const course = await this.courses.findById(courseId);
    if (!course) throw new NotFoundException('Course not found.');

    const enrollmentStatus = await this.enrollmentAccess.getEnrollmentStatus(user.sub, courseId);
    if (enrollmentStatus !== EnrollmentStatus.ACTIVE) {
      throw new ForbiddenException('Certificate access requires an active enrollment.');
    }

    const context = await this.accessContext.buildForCourse({
      userId: user.sub,
      course,
      enrollmentStatus,
    });
    if (!this.access.canAccessCourseContent({ context, course })) {
      throw new ForbiddenException('Access denied.');
    }

    const cert = await this.prisma.certificate.findUnique({
      where: { userId_courseId: { userId: user.sub, courseId } },
    });
    if (!cert) throw new NotFoundException('Certificate not found.');

    const verificationUrl = this.buildVerificationUrl(cert.verificationCode);
    return {
      id: cert.id,
      userId: cert.userId,
      courseId: cert.courseId.toString(),
      verificationCode: cert.verificationCode,
      verificationUrl,
      pdfUrl: cert.pdfUrl,
      studentName: cert.studentName ?? 'Unknown Student',
      courseName: cert.courseName ?? 'Unknown Course',
      instructorName: cert.instructorName ?? 'Unknown Instructor',
      issuedAt: cert.issuedAt.toISOString(),
      // Back-compat: the old placeholder field now points at the real verifier.
      certificateUrl: verificationUrl,
    };
  }

  private buildVerificationUrl(verificationCode: string): string {
    const base = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    return `${base}/certificates/${verificationCode}/verify`;
  }

  private parseBigIntId(value: string, fieldName: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${fieldName} must be a numeric string`);
    }
    return BigInt(value);
  }
}

