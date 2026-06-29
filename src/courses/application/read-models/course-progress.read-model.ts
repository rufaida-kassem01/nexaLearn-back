/**
 * CQRS-lite read model for learner progress (backed by `CourseProgressSnapshot` rows).
 */
export type CourseProgressReadModel = {
  userId: string;
  courseId: string;
  completedLessonCount: number;
  lastActivityAt: string | null;
  updatedAt: string;
};
