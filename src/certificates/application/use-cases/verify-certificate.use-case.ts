import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import {
  CERTIFICATE_READ_PORT,
  CertificateReadPort,
} from '../../domain/ports/certificate-read.port';
import { CertificateVerifiedEvent } from '../../domain/events/certificate.events';
import { CertificatePublicView, PLATFORM_NAME } from '../../domain/certificate.types';

/**
 * Public, unauthenticated certificate verification. Returns the safe public
 * view, or null when the code is unknown (the controller maps null → 404).
 *
 * The verification is recorded via a fire-and-forget `certificate.verified`
 * outbox event so the analytics hook (Phase 10) never adds latency to — or can
 * fail — the verifier's request.
 */
@Injectable()
export class VerifyCertificateUseCase {
  private readonly logger = new Logger(VerifyCertificateUseCase.name);

  constructor(
    @Inject(CERTIFICATE_READ_PORT)
    private readonly certificates: CertificateReadPort,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly config: ConfigService,
  ) {}

  async execute(input: {
    verificationCode: string;
    verifierIp?: string;
  }): Promise<CertificatePublicView | null> {
    const cert = await this.certificates.findByVerificationCode(input.verificationCode);
    if (!cert) return null;

    this.recordVerification(input.verificationCode, input.verifierIp ?? null);

    return {
      verificationCode: cert.verificationCode,
      studentName: cert.studentName ?? 'Unknown Student',
      courseName: cert.courseName ?? 'Unknown Course',
      instructorName: cert.instructorName ?? 'Unknown Instructor',
      platformName: PLATFORM_NAME,
      issuedAt: cert.issuedAt.toISOString(),
      verificationUrl: this.buildVerificationUrl(cert.verificationCode),
    };
  }

  /** Fire-and-forget: never blocks or fails the response. */
  private recordVerification(verificationCode: string, verifierIp: string | null): void {
    const event = new CertificateVerifiedEvent({
      verificationCode,
      verifiedAt: new Date().toISOString(),
      verifiedByIp: verifierIp,
    }) as unknown as { id: string; eventName: string; [key: string]: unknown };

    setImmediate(() => {
      void this.outboxPublisher
        .publishMany([event])
        .catch((err) =>
          this.logger.warn(`Failed to record certificate verification: ${String(err)}`),
        );
    });
  }

  private buildVerificationUrl(verificationCode: string): string {
    const base = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    return `${base}/certificates/${verificationCode}/verify`;
  }
}
