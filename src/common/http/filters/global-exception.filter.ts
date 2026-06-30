import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import {
  AccountLockedError,
  EmailAlreadyInUseError,
  InvalidCredentialsError,
  TokenReuseDetectedError,
  UnauthorizedError,
  UsernameTakenError,
} from '../../../auth/domain/exceptions/auth.exceptions';
import {
  CourseImmutableException,
  CategoryNotFoundException,
  CourseNotFoundException,
  DuplicateLessonOrderException,
  DuplicateModuleOrderException,
  InstructorNotFoundException,
  CourseOptimisticLockException,
  LessonNotFoundException,
  ModuleNotFoundException,
} from '../../../courses/domain/exceptions/course.exceptions';
import {
  AlreadyEnrolledException,
  EnrollmentNotActiveException,
  EnrollmentAlreadyExistsException,
  EnrollmentCourseNotFoundException,
  EnrollmentIdempotencyConflictException,
  EnrollmentInvariantException,
  InvalidEnrollmentTransitionException,
  EnrollmentNotFoundException,
  ReenrollmentAfterRefundException,
  RefundNotAllowedException,
} from '../../../enrollment/domain/exceptions/enrollment.exceptions';
import {
  DuplicateReviewException,
  InvalidRatingException,
  ReviewEligibilityException,
  ReviewNotEditableException,
  ReviewNotFoundException,
  ReviewNotOwnedException,
} from '../../../reviews/domain/exceptions/review.exceptions';
import {
  QuizAlreadyPublishedException,
  QuizAttemptExpiredException,
  QuizAttemptLimitExceededException,
  QuizAttemptNotFoundException,
  QuizAttemptNotInProgressException,
  QuizAttemptNotOwnedException,
  QuizInvalidForPublishException,
  QuizNotFoundException,
  QuizNotPublishedException,
} from '../../../assessment/domain/exceptions/assessment.exceptions';
import {
  DiscussionAccessDeniedException,
  DiscussionPinLimitExceededException,
  DiscussionPostAlreadyAcceptedException,
  DiscussionPostNotFoundException,
  DiscussionThreadConcurrencyException,
  DiscussionThreadHiddenException,
  DiscussionThreadLimitExceededException,
  DiscussionThreadNotFoundException,
} from '../../../discussion/domain/exceptions/discussion.exceptions';

type ExceptionBody = {
  statusCode?: number;
  message?: string | string[];
  error?: string;
  [key: string]: unknown;
};

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const errorResponse = exception.getResponse();
      const parsed =
        typeof errorResponse === 'string'
          ? { message: errorResponse }
          : (errorResponse as ExceptionBody);

      const message = Array.isArray(parsed.message)
        ? 'Validation failed for one or more fields.'
        : parsed.message || exception.message;
      const code = this.codeFromStatus(status, parsed.error);

      response.status(status).json({
        success: false,
        data: null,
        error: {
          code,
          message,
          details: Array.isArray(parsed.message) ? parsed.message : undefined,
          path: request.url,
        },
      });
      return;
    }

    const domain = this.mapDomainError(exception);
    if (domain) {
      response.status(domain.status).json({
        success: false,
        data: null,
        error: {
          code: domain.code,
          message: domain.message,
          path: request.url,
        },
      });
      return;
    }

    this.logger.error(
      `Unhandled exception: ${exception instanceof Error ? exception.message : exception}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      success: false,
      data: null,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Unexpected internal server error.',
        path: request.url,
      },
    });
  }

  private codeFromStatus(status: number, defaultError?: string): string {
    const byStatus: Record<number, string> = {
      [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
      [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
      [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
      [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
      [HttpStatus.CONFLICT]: 'CONFLICT',
      [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
      [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
    };
    return byStatus[status] || defaultError || 'HTTP_EXCEPTION';
  }

  private mapDomainError(
    exception: unknown,
  ): { status: number; code: string; message: string } | null {
    if (exception instanceof InvalidCredentialsError) {
      return {
        status: HttpStatus.UNAUTHORIZED,
        code: 'INVALID_CREDENTIALS',
        message: exception.message,
      };
    }
    if (exception instanceof AccountLockedError) {
      return {
        status: HttpStatus.LOCKED,
        code: 'ACCOUNT_LOCKED',
        message: exception.message,
      };
    }
    if (
      exception instanceof TokenReuseDetectedError ||
      exception instanceof UnauthorizedError
    ) {
      return {
        status: HttpStatus.UNAUTHORIZED,
        code: 'UNAUTHORIZED',
        message: exception.message,
      };
    }
    if (
      exception instanceof EmailAlreadyInUseError ||
      exception instanceof UsernameTakenError ||
      exception instanceof DuplicateModuleOrderException ||
      exception instanceof DuplicateLessonOrderException ||
      exception instanceof CourseOptimisticLockException ||
      exception instanceof DuplicateReviewException
    ) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        message: exception.message,
      };
    }
    if (exception instanceof InvalidRatingException) {
      return {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'INVALID_RATING',
        message: exception.message,
      };
    }
    if (
      exception instanceof ReviewNotOwnedException ||
      exception instanceof ReviewNotEditableException ||
      exception instanceof ReviewEligibilityException
    ) {
      return {
        status: HttpStatus.FORBIDDEN,
        code: 'FORBIDDEN',
        message: exception.message,
      };
    }
    if (
      exception instanceof CourseNotFoundException ||
      exception instanceof ModuleNotFoundException ||
      exception instanceof LessonNotFoundException ||
      exception instanceof InstructorNotFoundException ||
      exception instanceof CategoryNotFoundException ||
      exception instanceof EnrollmentNotFoundException ||
      exception instanceof EnrollmentCourseNotFoundException ||
      exception instanceof ReviewNotFoundException
    ) {
      return {
        status: HttpStatus.NOT_FOUND,
        code: 'RESOURCE_NOT_FOUND',
        message: exception.message,
      };
    }
    if (
      exception instanceof AlreadyEnrolledException ||
      exception instanceof EnrollmentAlreadyExistsException ||
      exception instanceof ReenrollmentAfterRefundException ||
      exception instanceof EnrollmentIdempotencyConflictException
    ) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        message: exception.message,
      };
    }
    if (exception instanceof RefundNotAllowedException) {
      return {
        status: HttpStatus.FORBIDDEN,
        code: 'REFUND_NOT_ALLOWED',
        message: exception.message,
      };
    }
    if (exception instanceof EnrollmentInvariantException) {
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'BAD_REQUEST',
        message: exception.message,
      };
    }
    if (exception instanceof InvalidEnrollmentTransitionException) {
      return {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'INVALID_ENROLLMENT_TRANSITION',
        message: exception.message,
      };
    }
    if (exception instanceof EnrollmentNotActiveException) {
      return {
        status: HttpStatus.FORBIDDEN,
        code: 'ENROLLMENT_NOT_ACTIVE',
        message: exception.message,
      };
    }
    if (exception instanceof CourseImmutableException) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'COURSE_IMMUTABLE',
        message: exception.message,
      };
    }

    // ── Phase 8: Assessment ──────────────────────────────────────────────
    if (
      exception instanceof QuizNotFoundException ||
      exception instanceof QuizAttemptNotFoundException
    ) {
      return {
        status: HttpStatus.NOT_FOUND,
        code: 'RESOURCE_NOT_FOUND',
        message: exception.message,
      };
    }
    if (exception instanceof QuizAlreadyPublishedException) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'QUIZ_ALREADY_PUBLISHED',
        message: exception.message,
      };
    }
    if (exception instanceof QuizAttemptLimitExceededException) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'QUIZ_ATTEMPT_LIMIT_EXCEEDED',
        message: exception.message,
      };
    }
    if (exception instanceof QuizInvalidForPublishException) {
      return {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'QUIZ_INVALID_FOR_PUBLISH',
        message: exception.message,
      };
    }
    if (exception instanceof QuizAttemptExpiredException) {
      return {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'QUIZ_ATTEMPT_EXPIRED',
        message: exception.message,
      };
    }
    if (exception instanceof QuizAttemptNotInProgressException) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'QUIZ_ATTEMPT_NOT_IN_PROGRESS',
        message: exception.message,
      };
    }
    if (exception instanceof QuizNotPublishedException) {
      return {
        status: HttpStatus.FORBIDDEN,
        code: 'QUIZ_NOT_PUBLISHED',
        message: exception.message,
      };
    }
    if (exception instanceof QuizAttemptNotOwnedException) {
      return {
        status: HttpStatus.FORBIDDEN,
        code: 'FORBIDDEN',
        message: exception.message,
      };
    }

    // ── Phase 9: Discussion & Q&A ────────────────────────────────────────
    if (
      exception instanceof DiscussionThreadNotFoundException ||
      exception instanceof DiscussionPostNotFoundException
    ) {
      return {
        status: HttpStatus.NOT_FOUND,
        code: 'RESOURCE_NOT_FOUND',
        message: exception.message,
      };
    }
    if (exception instanceof DiscussionPostAlreadyAcceptedException) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'DISCUSSION_POST_ALREADY_ACCEPTED',
        message: exception.message,
      };
    }
    if (
      exception instanceof DiscussionPinLimitExceededException ||
      exception instanceof DiscussionThreadLimitExceededException
    ) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'DISCUSSION_LIMIT_EXCEEDED',
        message: exception.message,
      };
    }
    if (exception instanceof DiscussionThreadHiddenException) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'DISCUSSION_THREAD_HIDDEN',
        message: exception.message,
      };
    }
    if (exception instanceof DiscussionThreadConcurrencyException) {
      return {
        status: HttpStatus.CONFLICT,
        code: 'DISCUSSION_THREAD_CONCURRENCY',
        message: exception.message,
      };
    }
    if (exception instanceof DiscussionAccessDeniedException) {
      return {
        status: HttpStatus.FORBIDDEN,
        code: 'FORBIDDEN',
        message: exception.message,
      };
    }
    return null;
  }
}
