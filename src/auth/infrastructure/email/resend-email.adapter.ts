import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

import { EmailAdapter } from '../../application/ports/email.adapter';

@Injectable()
export class ResendEmailAdapter implements EmailAdapter {
  private readonly logger = new Logger(ResendEmailAdapter.name);
  private readonly resend: Resend | null;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    const apiKey = this.config.get<string>('RESEND_API_KEY');
    this.resend = apiKey ? new Resend(apiKey) : null;
    this.from =
      this.config.get<string>('EMAIL_FROM') ?? 'Nexa Learn <no-reply@nexa-learn.com>';
  }

  async sendEmailVerification(
    to: string,
    username: string,
    verificationUrl: string,
  ): Promise<void> {
    try {
      await this.send({
        to,
        subject: 'Verify your Nexa Learn email',
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h1>Verify your email</h1>
            <p>Hi ${this.escape(username)},</p>
            <p>Confirm your email address to finish setting up your Nexa Learn account.</p>
            <p><a href="${this.escapeAttribute(verificationUrl)}">Verify email</a></p>
            <p>If you did not create this account, you can ignore this email.</p>
          </div>
        `,
      });
    } catch (error) {
      this.logger.error('Failed to send email verification', error as Error);
    }
  }

  async sendPasswordResetEmail(
    to: string,
    username: string,
    resetUrl: string,
  ): Promise<void> {
    try {
      await this.send({
        to,
        subject: 'Reset your Nexa Learn password',
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h1>Reset your password</h1>
            <p>Hi ${this.escape(username)},</p>
            <p>Use the link below to reset your Nexa Learn password.</p>
            <p><a href="${this.escapeAttribute(resetUrl)}">Reset password</a></p>
            <p>If you did not request this reset, you can ignore this email.</p>
          </div>
        `,
      });
    } catch (error) {
      this.logger.error('Failed to send password reset email', error as Error);
    }
  }

  async sendWelcomeEmail(to: string, username: string): Promise<void> {
    try {
      await this.send({
        to,
        subject: 'Welcome to Nexa Learn',
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h1>Welcome to Nexa Learn</h1>
            <p>Hi ${this.escape(username)},</p>
            <p>Your email is verified. You are ready to keep learning.</p>
          </div>
        `,
      });
    } catch (error) {
      this.logger.error('Failed to send welcome email', error as Error);
    }
  }

  private async send(input: {
    to: string;
    subject: string;
    html: string;
  }): Promise<void> {
    if (!this.resend) {
      this.logger.warn('RESEND_API_KEY is not configured; email skipped');
      return;
    }

    await this.resend.emails.send({
      from: this.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
    });
  }

  private escape(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private escapeAttribute(value: string): string {
    return this.escape(value);
  }
}
