export const NOTIFICATION_EMAIL_ADAPTER = Symbol('NOTIFICATION_EMAIL_ADAPTER');

export abstract class NotificationEmailAdapter {
  abstract sendNewReviewToInstructor(input: {
    to: string;
    instructorName: string;
    courseTitle: string;
    rating: number;
    reviewTitle: string | null;
  }): Promise<void>;

  abstract sendCertificateReady(
    to: string,
    input: {
      studentName: string;
      courseName: string;
      verificationUrl: string;
    },
  ): Promise<void>;

  abstract sendInstructorQuestionDigest(input: {
    to: string;
    instructorName: string;
    questionCount: number;
  }): Promise<void>;
}
