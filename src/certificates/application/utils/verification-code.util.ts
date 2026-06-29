import { randomBytes } from 'node:crypto';

/**
 * Verification-code helpers. Pure functions with no NestJS DI, so they can be
 * reused by the issuer handler, use cases, and the standalone backfill script.
 */

const VERIFICATION_CODE_BYTES = 32; // 256-bit entropy
const VERIFICATION_CODE_LENGTH = VERIFICATION_CODE_BYTES * 2; // hex chars

/** A 64-char lowercase-hex, 256-bit CSPRNG verification code. */
export function generateVerificationCode(): string {
  return randomBytes(VERIFICATION_CODE_BYTES).toString('hex');
}

/** Structural guard: exactly 64 lowercase hex chars. Cheap pre-DB validation. */
export function isValidVerificationCode(code: string): boolean {
  return (
    typeof code === 'string' &&
    code.length === VERIFICATION_CODE_LENGTH &&
    /^[0-9a-f]+$/.test(code)
  );
}
