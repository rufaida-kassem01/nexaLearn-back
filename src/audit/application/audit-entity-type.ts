export const AuditEntityType = {
  USER: 'user',
  SESSION: 'session',
  AUTH: 'auth',
  ROLE: 'role',
  EMAIL_VERIFICATION: 'email_verification',
  PASSWORD_RESET: 'password_reset',
  COURSE: 'course',
  INSTRUCTOR_APPLICATION: 'instructor_application',
  INSTRUCTOR_PROFILE: 'instructor_profile',
} as const;

export type AuditEntityType =
  (typeof AuditEntityType)[keyof typeof AuditEntityType];
