import { ConfigService } from '@nestjs/config';
import { VerifyCertificateUseCase } from './verify-certificate.use-case';
import { CertificateRecord } from '../../domain/ports/certificate-read.port';

const APP_URL = 'https://nexa.test';
const CODE = 'a'.repeat(64);

describe('VerifyCertificateUseCase', () => {
  let useCase: VerifyCertificateUseCase;
  let certificates: { findByVerificationCode: jest.Mock };
  let outboxPublisher: { publishMany: jest.Mock; publish: jest.Mock };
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

  beforeEach(() => {
    certificates = { findByVerificationCode: jest.fn() };
    outboxPublisher = {
      publishMany: jest.fn().mockResolvedValue(undefined),
      publish: jest.fn().mockResolvedValue(undefined),
    };
    config = { get: jest.fn().mockReturnValue(APP_URL) } as unknown as ConfigService;

    useCase = new VerifyCertificateUseCase(
      certificates as any,
      outboxPublisher as any,
      config,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('returns the public view for a valid verification code', async () => {
    certificates.findByVerificationCode.mockResolvedValue(makeRecord());

    const result = await useCase.execute({ verificationCode: CODE });

    expect(result).toEqual({
      verificationCode: CODE,
      studentName: 'John Doe',
      courseName: 'NestJS Mastery',
      instructorName: 'Prof Smith',
      platformName: 'Nexa-Learn',
      issuedAt: '2026-06-01T00:00:00.000Z',
      verificationUrl: `${APP_URL}/certificates/${CODE}/verify`,
    });
  });

  it('does not leak internal identifiers (id, userId, courseId)', async () => {
    certificates.findByVerificationCode.mockResolvedValue(makeRecord());

    const result = await useCase.execute({ verificationCode: CODE });

    expect(result).not.toBeNull();
    expect(result as Record<string, unknown>).not.toHaveProperty('id');
    expect(result as Record<string, unknown>).not.toHaveProperty('userId');
    expect(result as Record<string, unknown>).not.toHaveProperty('courseId');
  });

  it('returns null (does not throw) when the certificate is not found', async () => {
    certificates.findByVerificationCode.mockResolvedValue(null);

    await expect(
      useCase.execute({ verificationCode: 'nonexistent' }),
    ).resolves.toBeNull();
    expect(outboxPublisher.publishMany).not.toHaveBeenCalled();
  });

  it('publishes a fire-and-forget certificate.verified event after success', async () => {
    // Legacy timers expose runAllImmediates() for flushing setImmediate.
    jest.useFakeTimers({ legacyFakeTimers: true });
    certificates.findByVerificationCode.mockResolvedValue(makeRecord());

    await useCase.execute({ verificationCode: CODE, verifierIp: '203.0.113.7' });

    // setImmediate-scheduled: not published until the immediate queue is flushed.
    expect(outboxPublisher.publishMany).not.toHaveBeenCalled();
    jest.runAllImmediates();

    expect(outboxPublisher.publishMany).toHaveBeenCalledTimes(1);
    const [events] = outboxPublisher.publishMany.mock.calls[0];
    expect(events[0]).toMatchObject({
      eventName: 'certificate.verified',
      props: { verificationCode: CODE, verifiedByIp: '203.0.113.7' },
    });
  });

  it('looks up the code case-sensitively (no normalization)', async () => {
    certificates.findByVerificationCode.mockResolvedValue(null);
    const upper = 'ABC123';

    await useCase.execute({ verificationCode: upper });

    expect(certificates.findByVerificationCode).toHaveBeenCalledWith(upper);
  });
});
