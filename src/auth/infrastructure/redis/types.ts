export type SessionStatus = {
  userId: string;
  email: string;
  username: string;
  currentRefreshJti: string;
  revoked: boolean;
};

export interface AuthStore {
  registerSession(input: {
    userId: string;
    sessionId: string;
    currentRefreshJti: string;
    accessInvalidBeforeMs: number | null;
    email: string;
    username: string;
  }): Promise<void>;

  getSessionStatus(sessionId: string): Promise<SessionStatus | null>;

  rotateRefreshToken(input: {
    sessionId: string;
    oldRefreshJti: string;
    newRefreshJti: string;
  }): Promise<void>;

  revokeSession(sessionId: string, nowMs: number): Promise<void>;

  revokeAllSessionsForUser(userId: string, nowMs: number): Promise<void>;

  invalidateAccessForUser(
    userId: string,
    invalidBeforeMs: number,
  ): Promise<void>;

  getAccessInvalidBeforeMs(userId: string): Promise<number | null>;
}
