export class Session {
  constructor(
    public readonly id: string,
    public readonly userId: string,
    public readonly refreshTokenHash: string,
    public readonly revokedAt: Date | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly ipAddress: string | null,
    public readonly userAgent: string | null,
  ) {}

  isRevoked() {
    return this.revokedAt !== null;
  }
}
