/**
 * Certificate context view models and event payload contracts.
 * Pure TypeScript — no NestJS / Prisma imports so these can be shared by use
 * cases, the public web layer, and standalone scripts alike.
 */

/** Platform issuer label shown on every certificate artifact. */
export const PLATFORM_NAME = 'Nexa-Learn';

/**
 * Exactly what a public, unauthenticated verifier is allowed to see.
 * Deliberately excludes userId / internal id / numeric courseId.
 */
export type CertificatePublicView = {
  verificationCode: string;
  studentName: string;
  courseName: string;
  instructorName: string;
  platformName: string;
  issuedAt: string; // ISO-8601
  verificationUrl: string;
};

/**
 * The richer shape the authenticated owner receives from
 * GET /courses/:courseId/certificate. Includes internal identifiers and the
 * lazily-generated PDF URL.
 */
export type CertificateFullView = {
  id: string;
  userId: string;
  courseId: string; // stringified BigInt
  verificationCode: string;
  verificationUrl: string;
  pdfUrl: string | null;
  studentName: string;
  courseName: string;
  instructorName: string;
  issuedAt: string; // ISO-8601
  /** Back-compat alias of verificationUrl (the old placeholder field). */
  certificateUrl: string;
};

/** Outbox payload for `certificate.issued` (consumed by the Notification context). */
export type CertificateIssuedEventPayload = {
  certificateId: string;
  userId: string;
  courseId: string;
  verificationCode: string;
  studentName: string;
  courseName: string;
  verificationUrl: string;
  issuedAt: string; // ISO-8601
};
