import { ApiProperty } from '@nestjs/swagger';

/** Authenticated owner view (GET /courses/:courseId/certificate). */
export class CertificateResponseDto {
  @ApiProperty({ description: 'Certificate identifier (UUID string)' })
  id!: string;

  @ApiProperty({ description: 'User identifier who owns the certificate' })
  userId!: string;

  @ApiProperty({ description: 'Course identifier (string representation of BigInt)' })
  courseId!: string;

  @ApiProperty({ description: 'Public verification code (64-char hex)' })
  verificationCode!: string;

  @ApiProperty({ description: 'Public verification URL anyone can visit' })
  verificationUrl!: string;

  @ApiProperty({
    description: 'Downloadable PDF URL (null until generated/persisted)',
    nullable: true,
  })
  pdfUrl!: string | null;

  @ApiProperty({ description: 'Student name as captured at issuance' })
  studentName!: string;

  @ApiProperty({ description: 'Course name as captured at issuance' })
  courseName!: string;

  @ApiProperty({ description: 'Instructor name as captured at issuance' })
  instructorName!: string;

  @ApiProperty({ description: 'Certificate issuance timestamp (ISO string)' })
  issuedAt!: string;

  @ApiProperty({
    description: 'Deprecated: alias of verificationUrl (kept for backward compatibility)',
  })
  certificateUrl!: string;
}

/** Public, unauthenticated verification view (GET /certificates/:code/verify). */
export class CertificatePublicDto {
  @ApiProperty({ description: 'Public verification code (64-char hex)' })
  verificationCode!: string;

  @ApiProperty({ description: 'Student name as captured at issuance' })
  studentName!: string;

  @ApiProperty({ description: 'Course name as captured at issuance' })
  courseName!: string;

  @ApiProperty({ description: 'Instructor name as captured at issuance' })
  instructorName!: string;

  @ApiProperty({ description: 'Issuing platform name', example: 'Nexa-Learn' })
  platformName!: string;

  @ApiProperty({ description: 'Certificate issuance timestamp (ISO string)' })
  issuedAt!: string;

  @ApiProperty({ description: 'Canonical public verification URL' })
  verificationUrl!: string;
}
