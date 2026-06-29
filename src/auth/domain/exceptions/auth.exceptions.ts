export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class InvalidCredentialsError extends AuthError {}
export class EmailAlreadyInUseError extends AuthError {}
export class UsernameTakenError extends AuthError {}
export class AccountLockedError extends AuthError {}
export class UnauthorizedError extends AuthError {}
export class TokenReuseDetectedError extends AuthError {}
