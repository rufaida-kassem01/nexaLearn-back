export type EnrollmentIdempotencyBeginResult =
  | { kind: 'new' }
  | { kind: 'replay'; response: unknown }
  | { kind: 'conflict' };

export abstract class EnrollmentCommandIdempotencyPort {
  abstract tryBegin(
    key: string,
    requestFingerprint: string,
    ttlSeconds: number,
  ): Promise<EnrollmentIdempotencyBeginResult>;

  abstract complete(
    key: string,
    requestFingerprint: string,
    response: unknown,
    ttlSeconds: number,
  ): Promise<void>;
}

export const ENROLLMENT_COMMAND_IDEMPOTENCY = Symbol('ENROLLMENT_COMMAND_IDEMPOTENCY');
