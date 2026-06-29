import { InstructorApplicationStatus } from '../entities/instructor-application.entity';

export class InstructorApplicationAlreadyExistsException extends Error {
  constructor(userId: string) {
    super(`User ${userId} already has a pending instructor application`);
    this.name = 'InstructorApplicationAlreadyExistsException';
  }
}

export class InstructorApplicationInvalidTransitionException extends Error {
  constructor(
    current: InstructorApplicationStatus,
    target: InstructorApplicationStatus,
  ) {
    super(`Cannot transition from ${current} to ${target}`);
    this.name = 'InstructorApplicationInvalidTransitionException';
  }
}

export class InstructorNotFoundForUserException extends Error {
  constructor(userId: string) {
    super(`Instructor profile not found for user ${userId}`);
    this.name = 'InstructorNotFoundForUserException';
  }
}

export class UserAlreadyInstructorException extends Error {
  constructor(userId: string) {
    super(`User ${userId} is already an instructor`);
    this.name = 'UserAlreadyInstructorException';
  }
}
