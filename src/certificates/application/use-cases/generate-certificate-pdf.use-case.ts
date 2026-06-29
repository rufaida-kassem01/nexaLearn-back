import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CERTIFICATE_READ_PORT,
  CertificateReadPort,
} from '../../domain/ports/certificate-read.port';
import {
  STORAGE_PROVIDER,
  StorageProviderPort,
} from '../../../media/application/ports/storage-provider.port';
import { PLATFORM_NAME } from '../../domain/certificate.types';

export type GenerateCertificatePdfResult =
  | { cached: true; pdfUrl: string }
  | { cached: false; buffer: Buffer; mimeType: string; filename: string };

/**
 * Lazy PDF generation: render the certificate to a PDF on first request.
 * Phase 6 streams the bytes back and leaves `pdfUrl` null; Phase 7 will persist
 * to S3 and short-circuit on the cached URL.
 */
@Injectable()
export class GenerateCertificatePdfUseCase {
  private readonly logger = new Logger(GenerateCertificatePdfUseCase.name);

  constructor(
    @Inject(CERTIFICATE_READ_PORT)
    private readonly certificates: CertificateReadPort,
    @Inject(STORAGE_PROVIDER)
    private readonly storage: StorageProviderPort,
    private readonly config: ConfigService,
  ) {}

  async execute(input: {
    verificationCode: string;
    requestingUserId?: string;
  }): Promise<GenerateCertificatePdfResult> {
    const cert = await this.certificates.findByVerificationCode(input.verificationCode);
    if (!cert) throw new NotFoundException('Certificate not found.');

    // Already generated & persisted (Phase 7+) → serve the stored URL.
    if (cert.pdfUrl) {
      return { cached: true, pdfUrl: cert.pdfUrl };
    }

    const html = buildCertificateHtml({
      studentName: cert.studentName ?? 'Unknown Student',
      courseName: cert.courseName ?? 'Unknown Course',
      instructorName: cert.instructorName ?? 'Unknown Instructor',
      issuedAt: cert.issuedAt.toISOString(),
      verificationCode: cert.verificationCode,
      verificationUrl: this.buildVerificationUrl(cert.verificationCode),
    });

    // puppeteer is an optional/heavy dependency (`npm install puppeteer`).
    // Required lazily so the app builds and boots without it; only the PDF
    // route needs it at runtime.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const puppeteer = require('puppeteer');
    const browser = await puppeteer.launch({
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
      headless: true,
    });
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });
      const pdfBuffer: Buffer = await page.pdf({ format: 'A4', landscape: true });

      // Phase 7: persist to S3 and store the public URL on the certificate, so
      // subsequent requests short-circuit on the cached URL.
      try {
        const key = `certificates/${cert.userId}/${cert.verificationCode}.pdf`;
        const pdfUrl = await this.storage.uploadFile(key, pdfBuffer, 'application/pdf');
        await this.certificates.persistPdfUrl(cert.verificationCode, pdfUrl);
        return { cached: true, pdfUrl };
      } catch (err) {
        // Storage unavailable → still serve the freshly rendered bytes (Phase 6
        // fallback) so the user gets their certificate.
        this.logger.warn(
          `S3 persistence failed for ${cert.verificationCode}; streaming buffer: ${String(err)}`,
        );
        return {
          cached: false,
          buffer: pdfBuffer,
          mimeType: 'application/pdf',
          filename: `certificate-${cert.verificationCode}.pdf`,
        };
      }
    } finally {
      await browser.close();
    }
  }

  private buildVerificationUrl(verificationCode: string): string {
    const base = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    return `${base}/certificates/${verificationCode}/verify`;
  }
}

/** HTML-escape user-controlled snapshot strings before interpolating. */
function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A self-contained, print-ready certificate document (inline CSS, A4 landscape). */
export function buildCertificateHtml(cert: {
  studentName: string;
  courseName: string;
  instructorName: string;
  issuedAt: string;
  verificationCode: string;
  verificationUrl: string;
}): string {
  const issuedDate = new Date(cert.issuedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Certificate of Completion — ${esc(cert.courseName)}</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Helvetica Neue', Arial, sans-serif;
      background: #ffffff;
      color: #1f2933;
    }
    .certificate {
      width: 100%;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 48px;
    }
    .certificate__inner {
      width: 100%;
      max-width: 960px;
      text-align: center;
      border: 10px solid #0b5fff;
      border-radius: 14px;
      padding: 56px 64px;
    }
    .certificate__logo {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 2px;
      color: #0b5fff;
      text-transform: uppercase;
      margin-bottom: 28px;
    }
    .certificate__title {
      font-size: 30px;
      letter-spacing: 6px;
      text-transform: uppercase;
      color: #52606d;
      margin-bottom: 24px;
    }
    .certificate__recipient {
      font-family: 'Georgia', 'Times New Roman', serif;
      font-size: 56px;
      font-weight: 700;
      color: #102a43;
      margin: 8px 0 16px;
    }
    .certificate__text { font-size: 18px; color: #52606d; }
    .certificate__course {
      font-size: 30px;
      font-weight: 600;
      color: #0b5fff;
      margin: 16px 0 24px;
    }
    .certificate__instructor { font-size: 18px; color: #334e68; margin-bottom: 36px; }
    .certificate__meta {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: 40px;
    }
    .certificate__date,
    .certificate__signature { font-size: 14px; color: #52606d; }
    .certificate__signature-line {
      width: 200px;
      border-top: 1px solid #9aa5b1;
      margin-bottom: 6px;
    }
    .certificate__verify {
      margin-top: 32px;
      font-size: 11px;
      color: #829ab1;
      word-break: break-all;
    }
  </style>
</head>
<body>
  <div class="certificate">
    <div class="certificate__inner">
      <div class="certificate__logo">${esc(PLATFORM_NAME)}</div>
      <div class="certificate__title">Certificate of Completion</div>
      <p class="certificate__text">This certifies that</p>
      <div class="certificate__recipient">${esc(cert.studentName)}</div>
      <p class="certificate__text">has successfully completed</p>
      <div class="certificate__course">${esc(cert.courseName)}</div>
      <p class="certificate__instructor">Taught by ${esc(cert.instructorName)}</p>

      <div class="certificate__meta">
        <div class="certificate__date">
          Issued on<br /><strong>${esc(issuedDate)}</strong>
        </div>
        <div class="certificate__signature">
          <div class="certificate__signature-line"></div>
          ${esc(PLATFORM_NAME)}
        </div>
      </div>

      <div class="certificate__verify">
        Verify at ${esc(cert.verificationUrl)}
      </div>
    </div>
  </div>
</body>
</html>`;
}
