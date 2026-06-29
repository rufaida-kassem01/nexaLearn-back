import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HmacSignatureService } from '../../application/services/hmac-signature.service';
import { PipelineHmacGuard } from './pipeline-hmac.guard';

function makeContext(overrides: {
  headers?: Record<string, string>;
  body?: unknown;
} = {}): ExecutionContext {
  const headers = overrides.headers ?? {
    'x-pipeline-signature': 't=1718380800,v1=' + 'a'.repeat(64),
  };
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        headers,
        body: overrides.body ?? Buffer.from('{}', 'utf8'),
      }),
    }),
  } as any;
}

describe('PipelineHmacGuard', () => {
  let guard: PipelineHmacGuard;
  let hmacService: HmacSignatureService;
  let config: ConfigService;

  beforeEach(() => {
    config = {
      getOrThrow: jest.fn(() => 'test_secret'),
      get: jest.fn(() => '300'),
    } as unknown as ConfigService;
    hmacService = new HmacSignatureService(config);
    guard = new PipelineHmacGuard(hmacService);
  });

  it('allows a request with a valid signature', () => {
    const body = Buffer.from(JSON.stringify({ jobId: 'j1' }), 'utf8');
    const { header } = hmacService.sign(body);
    const ctx = makeContext({
      headers: { 'x-pipeline-signature': header },
      body,
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('rejects a request with no signature header', () => {
    const ctx = makeContext({ headers: {} });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects a request with an invalid signature', () => {
    const ctx = makeContext({
      headers: { 'x-pipeline-signature': 't=1000000,v1=' + 'b'.repeat(64) },
      body: Buffer.from('{}', 'utf8'),
    });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects a request where the body is not a Buffer', () => {
    const ctx = makeContext({
      body: { parsed: 'json' }, // not a Buffer
    });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects a request with an expired timestamp', () => {
    const body = Buffer.from(JSON.stringify({ x: 1 }), 'utf8');
    const serviceAny = hmacService as any;
    const oldDigest = serviceAny.computeDigest(1_500_000_000, body);
    const ctx = makeContext({
      headers: {
        'x-pipeline-signature': `t=1500000000,v1=${oldDigest}`,
      },
      body,
    });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects a request with a tampered body after signing', () => {
    const original = Buffer.from(JSON.stringify({ amount: 100 }), 'utf8');
    const { header } = hmacService.sign(original);
    const tampered = Buffer.from(JSON.stringify({ amount: 999 }), 'utf8');
    const ctx = makeContext({
      headers: { 'x-pipeline-signature': header },
      body: tampered,
    });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });
});
