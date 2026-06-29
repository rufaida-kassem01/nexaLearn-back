import { QuizEntity } from '../entities/quiz.entity';

/**
 * Persistence port for the Quiz authoring aggregate. Implementations load and
 * save the full aggregate (quiz + questions + options).
 */
export interface QuizRepository {
  findById(id: bigint): Promise<QuizEntity | null>;
  findByLessonId(lessonId: bigint): Promise<QuizEntity | null>;
  create(quiz: QuizEntity): Promise<QuizEntity>;
  save(quiz: QuizEntity): Promise<QuizEntity>;
  /** All published, non-deleted quizzes belonging to a course (certificate gate). */
  findPublishedByCourseId(courseId: bigint): Promise<QuizEntity[]>;
}
