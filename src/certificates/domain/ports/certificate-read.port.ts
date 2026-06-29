export const CERTIFICATE_READ_PORT = Symbol('CERTIFICATE_READ_PORT');

/** A certificate row as seen by the application layer (no Prisma types leak in). */
export type CertificateRecord = {
  id: string;
  userId: string;
  courseId: string; // stringified BigInt
  verificationCode: string;
  pdfUrl: string | null;
  studentName: string | null;
  courseName: string | null;
  instructorName: string | null;
  issuedAt: Date;
};

/**
 * Read side of the Certificate aggregate, consumed by use cases so they remain
 * free of @prisma/client imports. Implemented in infrastructure.
 */
export abstract class CertificateReadPort {
  abstract findByVerificationCode(
    verificationCode: string,
  ): Promise<CertificateRecord | null>;

  /** Phase 7: persist the S3/CloudFront URL after the PDF is uploaded. */
  abstract persistPdfUrl(verificationCode: string, pdfUrl: string): Promise<void>;
}
