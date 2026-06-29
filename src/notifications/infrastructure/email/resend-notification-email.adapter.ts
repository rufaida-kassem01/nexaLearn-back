import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { NotificationEmailAdapter } from '../../application/ports/notification-email.adapter';

@Injectable()
export class ResendNotificationEmailAdapter extends NotificationEmailAdapter {
  private readonly logger = new Logger(ResendNotificationEmailAdapter.name);
  private readonly resend: Resend | null;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    super();
    const apiKey = this.config.get<string>('RESEND_API_KEY');
    this.resend = apiKey ? new Resend(apiKey) : null;
    this.from =
      this.config.get<string>('EMAIL_FROM') ?? 'Nexa Learn <no-reply@nexa-learn.com>';
  }

  async sendNewReviewToInstructor(input: {
    to: string;
    instructorName: string;
    courseTitle: string;
    rating: number;
    reviewTitle: string | null;
  }): Promise<void> {
    const stars = '★'.repeat(input.rating) + '☆'.repeat(5 - input.rating);
    try {
      await this.send({
        to: input.to,
        subject: `New review on “${input.courseTitle}”`,
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h1>You have a new review</h1>
            <p>Hi ${this.escape(input.instructorName)},</p>
            <p>Your course <strong>${this.escape(input.courseTitle)}</strong> received a new review.</p>
            <p>Rating: ${stars} (${input.rating}/5)</p>
            ${input.reviewTitle ? `<p>“${this.escape(input.reviewTitle)}”</p>` : ''}
          </div>
        `,
      });
    } catch (error) {
      this.logger.error('Failed to send new-review notification', error as Error);
    }
  }

  async sendCertificateReady(
    to: string,
    input: { studentName: string; courseName: string; verificationUrl: string },
  ): Promise<void> {
    try {
      await this.send({
        to,
        subject: `Your certificate for “${input.courseName}” is ready`,
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h1>Congratulations, ${this.escape(input.studentName)}! 🎓</h1>
            <p>You've completed <strong>${this.escape(input.courseName)}</strong>.</p>
            <p>Your certificate is verifiable and shareable — anyone can confirm it here:</p>
            <p><a href="${this.escape(input.verificationUrl)}">${this.escape(input.verificationUrl)}</a></p>
          </div>
        `,
      });
    } catch (error) {
      this.logger.error('Failed to send certificate-ready notification', error as Error);
    }
  }

  async sendInstructorQuestionDigest(input: {
    to: string;
    instructorName: string;
    questionCount: number;
  }): Promise<void> {
    const noun = input.questionCount === 1 ? 'question' : 'questions';
    try {
      await this.send({
        to: input.to,
        subject: `You have ${input.questionCount} unanswered ${noun}`,
        html: `
          <div style="font-family: Arial, sans-serif; line-height: 1.6;">
            <h1>Unanswered questions</h1>
            <p>Hi ${this.escape(input.instructorName)},</p>
            <p>You have <strong>${input.questionCount}</strong> unanswered ${noun}
               in your courses waiting for more than 48 hours.</p>
            <p>Open your course discussions to help your learners.</p>
          </div>
        `,
      });
    } catch (error) {
      this.logger.error('Failed to send instructor question digest', error as Error);
    }
  }

  private async send(input: { to: string; subject: string; html: string }): Promise<void> {
    if (!this.resend) {
      this.logger.warn('RESEND_API_KEY is not configured; notification email skipped');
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
}
