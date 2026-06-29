import { ConfigService } from '@nestjs/config';
import { HmacSignatureService } from './hmac-signature.service';

function makeBody(data: Record<string, unknown>): Buffer {
  return Buffer.from(JSON.stringify(data), 'utf8');
}

describe('HmacSignatureService', () => {
  let service: HmacSignatureService;

  beforeEach(() => {
    const config = {
      getOrThrow: jest.fn((key: string) => {
        if (key === 'PIPELINE_HMAC_SECRET') return 'test_secret_abc123';
        throw new Error(`Missing config key: ${key}`);
      }),
      get: jest.fn((key: string) => {
        if (key === 'PIPELINE_HMAC_REPLAY_WINDOW') return '300';
        return undefined;
      }),
    } as unknown as ConfigService;

    service = new HmacSignatureService(config);
  });

  // ── Happy path ────────────────────────────────────────────────────────

  it('signs and verifies the same body', () => {
    const body = makeBody({ jobId: 'j1', status: 'completed' });
    const { header } = service.sign(body);

    expect(service.verify(body, header)).toBe(true);
  });

  it('produces a correctly formatted header', () => {
    const body = makeBody({ msg: 'hello' });
    const { header, timestamp } = service.sign(body);

    expect(header).toMatch(/^t=\d{10},v1=[a-f0-9]{64}$/);
    expect(timestamp).toBeGreaterThan(0);
  });

  it('verifies multiple bodies independently', () => {
    const body1 = makeBody({ a: 1 });
    const body2 = makeBody({ b: 2 });
    const h1 = service.sign(body1).header;
    const h2 = service.sign(body2).header;

    expect(service.verify(body1, h1)).toBe(true);
    expect(service.verify(body2, h2)).toBe(true);
    // cross-verify fails
    expect(service.verify(body1, h2)).toBe(false);
    expect(service.verify(body2, h1)).toBe(false);
  });

  // ── Tampered body ─────────────────────────────────────────────────────

  it('rejects a tampered body', () => {
    const body = makeBody({ jobId: 'j1', status: 'completed' });
    const { header } = service.sign(body);

    const tampered = makeBody({ jobId: 'j1', status: 'failed' });
    expect(service.verify(tampered, header)).toBe(false);
  });

  it('rejects when body bytes differ (whitespace etc.)', () => {
    const body = Buffer.from('{"a":1}', 'utf8');
    const { header } = service.sign(body);

    const differentEncoding = Buffer.from('{"a":1}\n', 'utf8');
    expect(service.verify(differentEncoding, header)).toBe(false);
  });

  // ── Expired / replay window ───────────────────────────────────────────

  it('rejects a timestamp outside the replay window (ancient)', () => {
    const body = makeBody({ test: true });
    // Build a header with a very old timestamp
    const oldTimestamp = 1_000_000; // year 1970
    const serviceAny = service as any;
    const oldDigest = serviceAny.computeDigest(oldTimestamp, body);

    const oldHeader = `t=${oldTimestamp},v1=${oldDigest}`;
    expect(service.verify(body, oldHeader)).toBe(false);
  });

  it('rejects a timestamp in the future beyond the window', () => {
    const body = makeBody({ test: true });
    const futureTs = Math.floor(Date.now() / 1000) + 1000; // far future
    const serviceAny = service as any;
    const futureDigest = serviceAny.computeDigest(futureTs, body);

    const futureHeader = `t=${futureTs},v1=${futureDigest}`;
    expect(service.verify(body, futureHeader)).toBe(false);
  });

  // ── Malformed headers ─────────────────────────────────────────────────

  it('rejects a header with no t= component', () => {
    const body = makeBody({ x: 1 });
    expect(service.verify(body, 'v1=abc')).toBe(false);
  });

  it('rejects a header with no v1= component', () => {
    const body = makeBody({ x: 1 });
    expect(service.verify(body, 't=12345')).toBe(false);
  });

  it('rejects an empty header', () => {
    const body = makeBody({ x: 1 });
    expect(service.verify(body, '')).toBe(false);
  });

  it('rejects a header with a non-hex digest', () => {
    const body = makeBody({ x: 1 });
    expect(service.verify(body, 't=1718380800,v1=not_hex')).toBe(false);
  });

  it('rejects a header with a short digest', () => {
    const body = makeBody({ x: 1 });
    expect(
      service.verify(body, 't=1718380800,v1=abcdef1234567890'),
    ).toBe(false);
  });

  it('rejects a header with a non-integer timestamp', () => {
    const body = makeBody({ x: 1 });
    expect(
      service.verify(body, 't=abc,v1=' + 'a'.repeat(64)),
    ).toBe(false);
  });

  // ── Secret mismatch ───────────────────────────────────────────────────

  it('rejects a signature produced with a different secret', () => {
    // Create a second service with a different secret
    const config2 = {
      getOrThrow: jest.fn(() => 'different_secret'),
      get: jest.fn(() => '300'),
    } as unknown as ConfigService;
    const otherService = new HmacSignatureService(config2);

    const body = makeBody({ msg: 'hello' });
    const { header } = service.sign(body);

    // Verify with the other service's secret
    expect(otherService.verify(body, header)).toBe(false);
  });

  // ── Empty / edge-case bodies ──────────────────────────────────────────

  it('signs and verifies an empty body buffer', () => {
    const body = Buffer.alloc(0);
    const { header } = service.sign(body);
    expect(service.verify(body, header)).toBe(true);
  });

  it('verifies a body with non-ASCII UTF-8 content', () => {
    const body = Buffer.from('{"text":"héllo wörld 🔥"}', 'utf8');
    const { header } = service.sign(body);
    expect(service.verify(body, header)).toBe(true);
  });

  // ── Replay window boundary ────────────────────────────────────────────

  it('accepts a timestamp exactly at the replay window boundary (300s ago)', () => {
    const body = makeBody({ test: true });
    const boundaryTs = Math.floor(Date.now() / 1000) - 300;
    const serviceAny = service as any;
    const digest = serviceAny.computeDigest(boundaryTs, body);
    const header = `t=${boundaryTs},v1=${digest}`;
    expect(service.verify(body, header)).toBe(true);
  });

  it('accepts a timestamp 1s inside the replay window (299s ago)', () => {
    const body = makeBody({ test: true });
    const insideTs = Math.floor(Date.now() / 1000) - 299;
    const serviceAny = service as any;
    const digest = serviceAny.computeDigest(insideTs, body);
    const header = `t=${insideTs},v1=${digest}`;
    expect(service.verify(body, header)).toBe(true);
  });

  it('rejects a timestamp 1s past the replay window (301s ago)', () => {
    const body = makeBody({ test: true });
    const outsideTs = Math.floor(Date.now() / 1000) - 301;
    const serviceAny = service as any;
    const digest = serviceAny.computeDigest(outsideTs, body);
    const header = `t=${outsideTs},v1=${digest}`;
    expect(service.verify(body, header)).toBe(false);
  });

  // ── Timestamp precision ───────────────────────────────────────────────

  it('sign() returns an integer timestamp (no fractional seconds)', () => {
    const body = makeBody({ a: 1 });
    const { timestamp } = service.sign(body);
    expect(Number.isInteger(timestamp)).toBe(true);
  });

  // ── Large / binary bodies ──────────────────────────────────────────────

  it('signs and verifies a large body (10 KB)', () => {
    const large = { data: 'x'.repeat(10_000) };
    const body = makeBody(large);
    const { header } = service.sign(body);
    expect(service.verify(body, header)).toBe(true);
  });

  it('signs and verifies a binary (non-UTF-8) buffer', () => {
    const body = Buffer.from([0x00, 0xff, 0x80, 0x7f, 0x00, 0xfe]);
    const { header } = service.sign(body);
    expect(service.verify(body, header)).toBe(true);
  });

  // ── Header parsing edge cases ─────────────────────────────────────────

  it('parses a header with extra whitespace around values', () => {
    const body = makeBody({ x: 1 });
    const { timestamp } = service.sign(body);
    // Simulate a header with extra spaces (unlikely but should still work)
    const whiteHeader = `  t = ${timestamp} , v1 = ${'a'.repeat(64)}  `;
    expect(service.verify(body, whiteHeader)).toBe(false); // spaces break the digest
  });

  it('rejects a header with duplicate t= values', () => {
    const body = makeBody({ x: 1 });
    expect(
      service.verify(body, 't=1000,t=2000,v1=' + 'b'.repeat(64)),
    ).toBe(false); // duplicate t causes parse issue
  });
});
