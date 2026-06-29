export class QuizNotFoundException extends Error {
  constructor(input: { quizId?: bigint; lessonId?: bigint }) {
    super(
      input.quizId != null
        ? `Quiz ${input.quizId.toString()} was not found.`
        : `No quiz was found for lesson ${input.lessonId?.toString()}.`,
    );
    this.name = 'QuizNotFoundException';
  }
}

export class QuizAttemptNotFoundException extends Error {
  constructor(attemptId: string) {
    super(`Quiz attempt ${attemptId} was not found.`);
    this.name = 'QuizAttemptNotFoundException';
  }
}

export class QuizAlreadyPublishedException extends Error {
  constructor(quizId: bigint) {
    super(`Quiz ${quizId.toString()} is published and cannot be modified.`);
    this.name = 'QuizAlreadyPublishedException';
  }
}

export class QuizInvalidForPublishException extends Error {
  constructor(reason: string) {
    super(`Quiz cannot be published: ${reason}.`);
    this.name = 'QuizInvalidForPublishException';
  }
}

export class QuizAttemptLimitExceededException extends Error {
  constructor(maxAttempts: number) {
    super(`Maximum number of attempts (${maxAttempts}) reached for this quiz.`);
    this.name = 'QuizAttemptLimitExceededException';
  }
}

export class QuizAttemptExpiredException extends Error {
  constructor(attemptId: string) {
    super(`Quiz attempt ${attemptId} has expired and can no longer be submitted.`);
    this.name = 'QuizAttemptExpiredException';
  }
}

export class QuizAttemptNotInProgressException extends Error {
  constructor(attemptId: string, status: string) {
    super(`Quiz attempt ${attemptId} is not in progress (status: ${status}).`);
    this.name = 'QuizAttemptNotInProgressException';
  }
}

export class QuizNotPublishedException extends Error {
  constructor(quizId: bigint) {
    super(`Quiz ${quizId.toString()} is not published and cannot be attempted.`);
    this.name = 'QuizNotPublishedException';
  }
}

export class QuizAttemptNotOwnedException extends Error {
  constructor(attemptId: string) {
    super(`Quiz attempt ${attemptId} does not belong to the requesting user.`);
    this.name = 'QuizAttemptNotOwnedException';
  }
}
