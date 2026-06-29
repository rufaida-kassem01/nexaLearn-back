export class User {
  constructor(
    public readonly id: string,
    public readonly username: string,
    public readonly email: string,
    public readonly passwordHash: string,
    public readonly isActive: boolean,
    public readonly isVerified: boolean,
    public readonly isDeleted: boolean,
    public readonly lockedUntil: Date | null,
    public readonly failedLoginAttempts: number,
    public readonly firstName: string | null,
    public readonly lastName: string | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly lastLoginAt: Date | null,
  ) {}

  isLocked(now: Date = new Date()) {
    return this.lockedUntil !== null && this.lockedUntil > now;
  }
}
