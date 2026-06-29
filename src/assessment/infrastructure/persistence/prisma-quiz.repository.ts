import { Injectable } from '@nestjs/common';
import { Prisma, QuestionType as PrismaQuestionType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { QuizEntity } from '../../domain/entities/quiz.entity';
import { QuestionEntity } from '../../domain/entities/question.entity';
import { QuestionOptionEntity } from '../../domain/entities/question-option.entity';
import { QuestionType } from '../../domain/question-type';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';

type OptionRow = {
  id: bigint;
  questionId: bigint;
  optionText: string;
  isCorrect: boolean;
  orderIndex: number;
};
type QuestionRow = {
  id: bigint;
  quizId: bigint;
  questionText: string;
  type: PrismaQuestionType;
  points: number;
  orderIndex: number;
  options: OptionRow[];
};
type QuizRow = {
  id: bigint;
  lessonId: bigint;
  title: string;
  description: string | null;
  passingScore: number;
  totalMarks: number;
  timeLimitMins: number | null;
  maxAttempts: number | null;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
  questions: QuestionRow[];
};

const QUIZ_INCLUDE = {
  questions: {
    orderBy: { orderIndex: 'asc' as const },
    include: { options: { orderBy: { orderIndex: 'asc' as const } } },
  },
};

@Injectable()
export class PrismaQuizRepository implements QuizRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: bigint): Promise<QuizEntity | null> {
    const row = await this.prisma.quiz.findFirst({
      where: { id, isDeleted: false },
      include: QUIZ_INCLUDE,
    });
    return row ? this.toEntity(row as QuizRow) : null;
  }

  async findByLessonId(lessonId: bigint): Promise<QuizEntity | null> {
    const row = await this.prisma.quiz.findFirst({
      where: { lessonId, isDeleted: false },
      include: QUIZ_INCLUDE,
    });
    return row ? this.toEntity(row as QuizRow) : null;
  }

  async findPublishedByCourseId(courseId: bigint): Promise<QuizEntity[]> {
    const rows = await this.prisma.quiz.findMany({
      where: {
        isPublished: true,
        isDeleted: false,
        lesson: { module: { courseId } },
      },
      include: QUIZ_INCLUDE,
    });
    return rows.map((r) => this.toEntity(r as QuizRow));
  }

  async create(quiz: QuizEntity): Promise<QuizEntity> {
    const created = await this.prisma.quiz.create({
      data: {
        lessonId: quiz.lessonId,
        title: quiz.title,
        description: quiz.description,
        passingScore: quiz.passingScore,
        totalMarks: quiz.totalMarks,
        timeLimitMins: quiz.timeLimitMins,
        maxAttempts: quiz.maxAttempts,
        isPublished: quiz.isPublished,
        createdAt: quiz.createdAt,
        updatedAt: quiz.updatedAt,
        questions: {
          create: quiz.getQuestions().map((q) => this.toQuestionCreate(q)),
        },
      },
      include: QUIZ_INCLUDE,
    });
    return this.toEntity(created as QuizRow);
  }

  /**
   * Persists scalar changes plus a child diff:
   *  - questions present in the DB but absent from the entity are deleted
   *    (handles removeQuestion; cascades to their options),
   *  - questions with id==null are created with their options,
   *  - existing questions get their scalars refreshed and any new (id==null)
   *    options created.
   * Publish/unpublish therefore touch no child rows (all ids present) — so they
   * never collide with the attempt_answers RESTRICT FKs.
   */
  async save(quiz: QuizEntity): Promise<QuizEntity> {
    const id = quiz.id!;
    await this.prisma.$transaction(async (tx) => {
      await tx.quiz.update({
        where: { id },
        data: {
          title: quiz.title,
          description: quiz.description,
          passingScore: quiz.passingScore,
          totalMarks: quiz.totalMarks,
          timeLimitMins: quiz.timeLimitMins,
          maxAttempts: quiz.maxAttempts,
          isPublished: quiz.isPublished,
          updatedAt: quiz.updatedAt,
        },
      });

      const keepIds = quiz
        .getQuestions()
        .map((q) => q.id)
        .filter((qid): qid is bigint => qid != null);
      await tx.question.deleteMany({
        where: { quizId: id, id: { notIn: keepIds.length ? keepIds : [BigInt(-1)] } },
      });

      for (const question of quiz.getQuestions()) {
        if (question.id == null) {
          const createdQ = await tx.question.create({
            data: { quizId: id, ...this.toQuestionCreate(question) },
            include: { options: true },
          });
          question.id = createdQ.id;
          this.backfillOptionIds(question, createdQ.options);
        } else {
          await tx.question.update({
            where: { id: question.id },
            data: {
              questionText: question.questionText,
              type: question.type as unknown as PrismaQuestionType,
              points: question.points,
              orderIndex: question.orderIndex,
            },
          });
          for (const option of question.getOptions()) {
            if (option.id == null) {
              const createdO = await tx.questionOption.create({
                data: {
                  questionId: question.id,
                  optionText: option.optionText,
                  isCorrect: option.isCorrect,
                  orderIndex: option.orderIndex,
                },
              });
              option.id = createdO.id;
              option.questionId = question.id;
            }
          }
        }
      }
    });

    const reloaded = await this.findById(id);
    return reloaded!;
  }

  private toQuestionCreate(
    question: QuestionEntity,
  ): Omit<Prisma.QuestionCreateWithoutQuizInput, 'quiz'> {
    return {
      questionText: question.questionText,
      type: question.type as unknown as PrismaQuestionType,
      points: question.points,
      orderIndex: question.orderIndex,
      options: {
        create: question.getOptions().map((o) => ({
          optionText: o.optionText,
          isCorrect: o.isCorrect,
          orderIndex: o.orderIndex,
        })),
      },
    };
  }

  private backfillOptionIds(question: QuestionEntity, rows: OptionRow[]): void {
    const byOrder = new Map(rows.map((r) => [r.orderIndex, r]));
    for (const option of question.getOptions()) {
      const row = byOrder.get(option.orderIndex);
      if (row) {
        option.id = row.id;
        option.questionId = question.id;
      }
    }
  }

  private toEntity(row: QuizRow): QuizEntity {
    return new QuizEntity({
      id: row.id,
      lessonId: row.lessonId,
      title: row.title,
      description: row.description,
      passingScore: row.passingScore,
      totalMarks: row.totalMarks,
      timeLimitMins: row.timeLimitMins,
      maxAttempts: row.maxAttempts,
      isPublished: row.isPublished,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      questions: row.questions.map(
        (q) =>
          new QuestionEntity({
            id: q.id,
            quizId: q.quizId,
            questionText: q.questionText,
            type: q.type as unknown as QuestionType,
            points: q.points,
            orderIndex: q.orderIndex,
            options: q.options.map(
              (o) =>
                new QuestionOptionEntity({
                  id: o.id,
                  questionId: o.questionId,
                  optionText: o.optionText,
                  isCorrect: o.isCorrect,
                  orderIndex: o.orderIndex,
                }),
            ),
          }),
      ),
    });
  }
}
