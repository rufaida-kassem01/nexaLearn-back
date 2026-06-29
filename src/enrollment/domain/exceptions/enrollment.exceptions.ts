export class AlreadyEnrolledException extends Error {
  constructor(userId: string, courseId: bigint) {
    super(`User ${userId} is already enrolled in course ${courseId.toString()}.`);
    this.name = 'AlreadyEnrolledException';
  }
}

export class EnrollmentNotFoundException extends Error {
  constructor(input: { enrollmentId?: string; userId?: string; courseId?: bigint }) {
    super(
      input.enrollmentId
        ? `Enrollment ${input.enrollmentId} was not found.`
        : `Enrollment not found for user ${input.userId} in course ${input.courseId?.toString()}.`,
    );
    this.name = 'EnrollmentNotFoundException';
  }
}

export class InvalidEnrollmentTransitionException extends Error {
  constructor(enrollmentId: string, from: string, to: string) {
    super(
      `Invalid transition for enrollment ${enrollmentId}: cannot move from ${from} to ${to}.`,
    );
    this.name = 'InvalidEnrollmentTransitionException';
  }
}

export class EnrollmentNotActiveException extends Error {
  constructor(enrollmentId: string, currentStatus: string) {
    super(
      `Enrollment ${enrollmentId} is not active. Current status is ${currentStatus}.`,
    );
    this.name = 'EnrollmentNotActiveException';
  }
}

// Compatibility aliases used by existing code paths.
export class EnrollmentAlreadyExistsException extends AlreadyEnrolledException {
  constructor(userId: string, courseId: bigint) {
    super(userId, courseId);
    this.name = 'EnrollmentAlreadyExistsException';
  }
}

export class EnrollmentInvariantException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EnrollmentInvariantException';
  }
}

export class EnrollmentCourseNotFoundException extends Error {
  constructor(courseId: bigint) {
    super(`Course ${courseId.toString()} was not found.`);
    this.name = 'EnrollmentCourseNotFoundException';
  }
}

export class ReenrollmentAfterRefundException extends Error {
  constructor(userId: string, courseId: bigint) {
    super(`Cannot re-enroll after refund for user ${userId} in course ${courseId.toString()}.`);
    this.name = 'ReenrollmentAfterRefundException';
  }
}

export class RefundNotAllowedException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RefundNotAllowedException';
  }
}

export class EnrollmentIdempotencyConflictException extends Error {
  constructor() {
    super('Idempotency-Key was reused with a different request payload.');
    this.name = 'EnrollmentIdempotencyConflictException';
  }
}
