import { Session } from '../entities/session.entity';

export type CreateSessionInput = {
  userId: string;
  refreshTokenHash: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  deviceFingerprint?: string | null;
  expiresAt?: Date | null;
};

export interface SessionRepository {
  create(input: CreateSessionInput): Promise<Session>;

  findById(id: string): Promise<Session | null>;

  updateRefreshTokenHash(input: {
    sessionId: string;
    refreshTokenHash: string;
  }): Promise<void>;

  revokeSession(sessionId: string, revokedAt: Date): Promise<void>;
  revokeAllForUser(userId: string, revokedAt: Date): Promise<void>;
}
