export class InvalidRatingException extends Error {
  constructor(value: number) {
    super(`Rating must be an integer between 1 and 5. Received: ${value}.`);
    this.name = 'InvalidRatingException';
  }
}

export class ReviewNotFoundException extends Error {
  constructor(input: { reviewId?: string; userId?: string; courseId?: bigint }) {
    super(
      input.reviewId
        ? `Review ${input.reviewId} was not found.`
        : `Review not found for user ${input.userId} in course ${input.courseId?.toString()}.`,
    );
    this.name = 'ReviewNotFoundException';
  }
}

export class DuplicateReviewException extends Error {
  constructor(userId: string, courseId: bigint) {
    super(`User ${userId} has already reviewed course ${courseId.toString()}.`);
    this.name = 'DuplicateReviewException';
  }
}

export class ReviewNotEditableException extends Error {
  constructor(reviewId: string, status: string) {
    super(`Review ${reviewId} cannot be modified while in status ${status}.`);
    this.name = 'ReviewNotEditableException';
  }
}

export class ReviewNotOwnedException extends Error {
  constructor(reviewId: string) {
    super(`Review ${reviewId} does not belong to the requesting user.`);
    this.name = 'ReviewNotOwnedException';
  }
}

export class ReviewEligibilityException extends Error {
  constructor(reason: string) {
    super(`Not eligible to review this course: ${reason}.`);
    this.name = 'ReviewEligibilityException';
  }
}
