/**
 * Central registry of audit actions. Use these constants everywhere — avoid ad-hoc strings
 * so dashboards, alerts, and analytics can rely on stable identifiers.
 */
export const AuditAction = {
  // Authentication
  AUTH_LOGIN_SUCCESS: 'auth.login.success',
  AUTH_LOGIN_FAILED: 'auth.login.failed',
  AUTH_LOGOUT: 'auth.logout',
  AUTH_SIGNUP_SUCCESS: 'auth.signup.success',
  AUTH_SIGNUP_FAILED: 'auth.signup.failed',
  AUTH_REFRESH_SUCCESS: 'auth.refresh.success',
  AUTH_REFRESH_FAILED: 'auth.refresh.failed',
  AUTH_REFRESH_REUSE_DETECTED: 'auth.refresh.reuse_detected',

  // Account security (invoke when corresponding flows exist)
  USER_PASSWORD_CHANGED: 'user.password.changed',
  USER_PASSWORD_RESET_REQUESTED: 'user.password.reset_requested',
  USER_PASSWORD_RESET_COMPLETED: 'user.password.reset_completed',
  USER_EMAIL_VERIFICATION_SENT: 'user.email.verification_sent',
  USER_EMAIL_VERIFIED: 'user.email.verified',
  USER_EMAIL_CHANGED: 'user.email.changed',

  // User lifecycle / RBAC
  USER_CREATED: 'user.created',
  USER_DELETED: 'user.deleted',
  USER_ROLE_ASSIGNED: 'user.role.assigned',
  USER_ROLE_REVOKED: 'user.role.revoked',

  // Sessions
  SESSION_CREATED: 'session.created',
  SESSION_REVOKED: 'session.revoked',
  SESSION_REVOKED_ALL_FOR_USER: 'session.revoked_all_for_user',

  // Courses
  COURSE_MODULE_ADDED: 'course.module.added',
  COURSE_LESSON_ADDED: 'course.lesson.added',
  COURSE_PUBLISHED: 'course.published',

  // Instructor
  INSTRUCTOR_APPLICATION_SUBMITTED: 'instructor.application.submitted',
  INSTRUCTOR_APPLICATION_APPROVED: 'instructor.application.approved',
  INSTRUCTOR_APPLICATION_REJECTED: 'instructor.application.rejected',
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];
