import { Injectable } from '@nestjs/common';
import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuizAttemptEntity } from '../../domain/entities/quiz-attempt.entity';
import { QuestionType } from '../../domain/question-type';
import { GradeResult } from '../../domain/grade-result';
import { GradingStatus } from '../../domain/grading-status';

export type { GradeResult, AnswerResult } from '../../domain/grade-result';

export interface PendingAnswerInfo {
  answerId: string;
  questionId: bigint;
  questionText: string;
  textAnswer: string;
}

/**
 * Grades MCQ/TRUE_FALSE questions synchronously. SHORT_ANSWER questions
 * are skipped — the caller stamps gradingStatus=PENDING and dispatches them
 * to the pipeline for async grading.
 */
export function gradeQuizAttempt(
  quiz: QuizEntity,
  attempt: QuizAttemptEntity,
): GradeResult {
  const questions = quiz.getQuestions();

  const answerByQuestion = new Map(
    attempt.answers.map((a) => [a.questionId.toString(), a]),
  );

  let totalPoints = 0;
  let earnedPoints = 0;
  const answerResults = questions
    .filter((q) => q.type !== QuestionType.SHORT_ANSWER)
    .map((question) => {
      const maxPoints = question.points;
      totalPoints += maxPoints;

      const answer = answerByQuestion.get(question.id?.toString() ?? '');
      const correctOptionIds = question.getCorrectOptionIds().map((id) => id.toString());

      const isCorrect =
        answer?.selectedOptionId != null &&
        correctOptionIds.length === 1 &&
        correctOptionIds[0] === answer.selectedOptionId.toString();

      const awarded = isCorrect ? maxPoints : 0;
      earnedPoints += awarded;

      return {
        questionId: question.id as bigint,
        isCorrect,
        earnedPoints: awarded,
        maxPoints,
      };
    });

  const score = totalPoints === 0 ? 0 : Math.round((earnedPoints / totalPoints) * 100);
  const isPassed = totalPoints > 0 && score >= quiz.passingScore;

  return { score, isPassed, totalPoints, earnedPoints, answerResults };
}

/**
 * Calculates the final grade from stored `isCorrect` values on each answer.
 * Used after all async SHORT_ANSWER callbacks have arrived.
 */
export function calculateGradeFromStoredAnswers(
  quiz: QuizEntity,
  attempt: QuizAttemptEntity,
): GradeResult {
  const questions = quiz.getQuestions();
  let totalPoints = 0;
  let earnedPoints = 0;

  const answerResults = questions.map((question) => {
    const maxPoints = question.points;
    totalPoints += maxPoints;

    const answer = attempt.answers.find(
      (a) => a.questionId === question.id,
    );
    const isCorrect = answer?.isCorrect ?? false;
    const awarded = isCorrect ? maxPoints : 0;
    earnedPoints += awarded;

    return {
      questionId: question.id as bigint,
      isCorrect,
      earnedPoints: awarded,
      maxPoints,
    };
  });

  const score = totalPoints === 0 ? 0 : Math.round((earnedPoints / totalPoints) * 100);
  const isPassed = totalPoints > 0 && score >= quiz.passingScore;

  return { score, isPassed, totalPoints, earnedPoints, answerResults };
}

@Injectable()
export class QuizGradingService {
  grade(quiz: QuizEntity, attempt: QuizAttemptEntity): GradeResult {
    return gradeQuizAttempt(quiz, attempt);
  }
}
