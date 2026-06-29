import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// puppeteer is not installed in this project (lazy `require` at runtime), so the
// mock must be virtual. Handles are mutated per-test to simulate success/error.
const pdfMock = jest.fn();
const setContentMock = jest.fn().mockResolvedValue(undefined);
const closeMock = jest.fn().mockResolvedValue(undefined);
const newPageMock = jest.fn();
const launchMock = jest.fn();

jest.mock(
  'puppeteer',
  () => ({ launch: (...args: unknown[]) => launchMock(...args) }),
  { virtual: true },
);

import {
  GenerateCertificatePdfUseCase,
  buildCertificateHtml,
} from './generate-certificate-pdf.use-case';
import { CertificateRecord } from '../../domain/ports/certificate-read.port';

const APP_URL = 'https://nexa.test';
const CODE = 'b'.repeat(64);

describe('GenerateCertificatePdfUseCase', () => {
  let useCase: GenerateCertificatePdfUseCase;
  let certificates: { findByVerificationCode: jest.Mock; persistPdfUrl: jest.Mock };
  let config: ConfigService;

  const makeRecord = (overrides: Partial<CertificateRecord> = {}): CertificateRecord => ({
    id: 'cert-1',
    userId: 'user-1',
    courseId: '101',
    verificationCode: CODE,
    pdfUrl: null,
    studentName: 'John Doe',
    courseName: 'NestJS Mastery',
    instructorName: 'Prof Smith',
    issuedAt: new Date('2026-06-01T00:00:00.000Z'),
    ...overrides,
  });

  let storage: { uploadFile: jest.Mock };

  beforeEach(() => {
    jest.clearAllMocks();
    pdfMock.mockResolvedValue(Buffer.from('fake-pdf-content'));
    newPageMock.mockResolvedValue({ setContent: setContentMock, pdf: pdfMock });
    launchMock.mockResolvedValue({ newPage: newPageMock, close: closeMock });

    certificates = { findByVerificationCode: jest.fn(), persistPdfUrl: jest.fn() };
    storage = { uploadFile: jest.fn() };
    config = { get: jest.fn().mockReturnValue(APP_URL) } as unknown as ConfigService;
    useCase = new GenerateCertificatePdfUseCase(
      certificates as any,
      storage as any,
      config,
    );
  });

  it('renders, uploads to S3, persists the URL, and returns the cached URL', async () => {
    certificates.findByVerificationCode.mockResolvedValue(makeRecord());
    const pdfUrl = `https://cdn.test/certificates/user-1/${CODE}.pdf`;
    storage.uploadFile.mockResolvedValue(pdfUrl);

    const result = await useCase.execute({ verificationCode: CODE });

    expect(result).toEqual({ cached: true, pdfUrl });
    expect(storage.uploadFile).toHaveBeenCalledWith(
      `certificates/user-1/${CODE}.pdf`,
      Buffer.from('fake-pdf-content'),
      'application/pdf',
    );
    expect(certificates.persistPdfUrl).toHaveBeenCalledWith(CODE, pdfUrl);
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to streaming the buffer when S3 upload fails', async () => {
    certificates.findByVerificationCode.mockResolvedValue(makeRecord());
    storage.uploadFile.mockRejectedValue(new Error('s3 down'));

    const result = await useCase.execute({ verificationCode: CODE });

    expect(result).toEqual({
      cached: false,
      buffer: Buffer.from('fake-pdf-content'),
      mimeType: 'application/pdf',
      filename: `certificate-${CODE}.pdf`,
    });
    expect(certificates.persistPdfUrl).not.toHaveBeenCalled();
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it('returns the cached url without launching puppeteer when pdfUrl is set', async () => {
    certificates.findByVerificationCode.mockResolvedValue(
      makeRecord({ pdfUrl: 'https://cdn.test/certs/abc.pdf' }),
    );

    const result = await useCase.execute({ verificationCode: CODE });

    expect(result).toEqual({ cached: true, pdfUrl: 'https://cdn.test/certs/abc.pdf' });
    expect(launchMock).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when the certificate is not found', async () => {
    certificates.findByVerificationCode.mockResolvedValue(null);

    await expect(
      useCase.execute({ verificationCode: 'nope' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(launchMock).not.toHaveBeenCalled();
  });

  it('always closes the browser, even when PDF rendering throws', async () => {
    certificates.findByVerificationCode.mockResolvedValue(makeRecord());
    pdfMock.mockRejectedValue(new Error('render boom'));

    await expect(useCase.execute({ verificationCode: CODE })).rejects.toThrow('render boom');
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  describe('buildCertificateHtml', () => {
    it('includes all required fields in the rendered HTML', () => {
      const html = buildCertificateHtml({
        studentName: 'John Doe',
        courseName: 'NestJS Mastery',
        instructorName: 'Prof Smith',
        issuedAt: '2026-06-01T00:00:00.000Z',
        verificationCode: CODE,
        verificationUrl: `${APP_URL}/certificates/${CODE}/verify`,
      });

      expect(html).toContain('John Doe');
      expect(html).toContain('NestJS Mastery');
      expect(html).toContain('Prof Smith');
      expect(html).toContain('June 1, 2026'); // issuedAt formatted (en-US)
      expect(html).toContain(`${APP_URL}/certificates/${CODE}/verify`);
      expect(html).toContain('Certificate of Completion');
    });

    it('HTML-escapes user-controlled snapshot fields', () => {
      const html = buildCertificateHtml({
        studentName: '<script>alert(1)</script>',
        courseName: 'Safe',
        instructorName: 'Safe',
        issuedAt: '2026-06-01T00:00:00.000Z',
        verificationCode: CODE,
        verificationUrl: `${APP_URL}/x`,
      });

      expect(html).not.toContain('<script>alert(1)</script>');
      expect(html).toContain('&lt;script&gt;');
    });
  });
});
