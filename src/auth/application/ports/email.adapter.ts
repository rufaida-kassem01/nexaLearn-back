export const EMAIL_ADAPTER = Symbol('EMAIL_ADAPTER');

export abstract class EmailAdapter {
  abstract sendEmailVerification(
    to: string,
    username: string,
    verificationUrl: string,
  ): Promise<void>;

  abstract sendPasswordResetEmail(
    to: string,
    username: string,
    resetUrl: string,
  ): Promise<void>;

  abstract sendWelcomeEmail(to: string, username: string): Promise<void>;
}
