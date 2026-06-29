/**
 * Precomputed access facts for a viewer against a single course (CQRS-lite read-side composition).
 */
export type CourseAccessContext = {
  viewerUserId: string | null;
  isAdmin: boolean;
  isInstructorForCourse: boolean;
  hasEnrollment: boolean;
  enrollmentIsActive: boolean;
};
