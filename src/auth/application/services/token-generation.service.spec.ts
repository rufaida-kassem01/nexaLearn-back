import {
  generateSecureToken,
  hashToken,
} from './token-generation.service';

describe('generateSecureToken', () => {
  it('returns a 64-character hex string', () => {
    const token = generateSecureToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('produces different values on successive calls', () => {
    const a = generateSecureToken();
    const b = generateSecureToken();
    expect(a).not.toBe(b);
  });
});

describe('hashToken', () => {
  it('returns a valid hex string', () => {
    const hash = hashToken('anything');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic — same input produces the same hash', () => {
    const a = hashToken('hello');
    const b = hashToken('hello');
    expect(a).toBe(b);
  });

  it('produces different outputs for different inputs', () => {
    const a = hashToken('hello');
    const b = hashToken('world');
    expect(a).not.toBe(b);
  });
});
