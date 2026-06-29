export interface IdempotencyStore {
  begin(key: string, ttlSeconds: number): Promise<boolean>;
  get<T>(key: string): Promise<T | null>;
  complete<T>(key: string, response: T, ttlSeconds: number): Promise<void>;
}

export const IDEMPOTENCY_STORE = Symbol('IDEMPOTENCY_STORE');
