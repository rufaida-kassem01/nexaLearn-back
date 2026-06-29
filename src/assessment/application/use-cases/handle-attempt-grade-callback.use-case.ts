import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToClass } from 'class-transformer';
import { PrismaService } from '../../../prisma/prisma.service';
import { GradingStatus } from '@prisma/client';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import type { QuizAttemptRepository } from '../../domain/repositories/quiz-attempt.repository';
import { QUIZ_ATTEMPT_REPOSITORY, QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { AttemptGradeCallbackDto } from '../../presentation/dtos/attempt-grade-callback.dto';
import { AttemptFinalizerService } from '../services/attempt-finalizer.service';


const HANDLER_NAME = 'HandleAttemptGradeCallbackUseCase';

export interface AttemptGradeCallbackResult {
  answerId: string;
  applied: boolean;
}

@Injectable()
export class HandleAttemptGradeCallbackUseCase {
  private readonly logger = new Logger(HandleAttemptGradeCallbackUseCase.name);

  constructor(
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    @Inject(QUIZ_ATTEMPT_REPOSITORY) private readonly attemptsRepo: QuizAttemptRepository,
    private readonly finalizer: AttemptFinalizerService,
    private readonly prisma: PrismaService,
  ) {}

  async execute(rawBody: string): Promise<AttemptGradeCallbackResult> {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      throw new BadRequestException('Invalid JSON payload');
    }

    const dto: AttemptGradeCallbackDto = plainToClass(AttemptGradeCallbackDto, parsed as object);
    const errors = await validate(dto as unknown as object);
    if (errors.length > 0) {
      throw new BadRequestException(
        errors.flatMap((e) => {
          if (!e.constraints) return [];
          return Object.values(e.constraints);
        }).join('; '),
      );
    }

    // Claim + apply + finalize all run in ONE transaction. The exactly-once
    // guard must be atomic with the effect: if the claim committed separately
    // and the answer update (or finalization) then failed, the retry would be
    // skipped as a duplicate and the answer would stay PENDING forever. A
    // duplicate claim aborts the INSERT, detected via `claimed === false`, and
    // we return before issuing any further statement on the aborted tx.
    const applied = await this.prisma.$transaction(async (tx) => {
      const claimed = await tryBeginProjectionEvent({
        tx,
        eventId: dto.answerId,
        handlerName: HANDLER_NAME,
      });
      if (!claimed) {
        this.logger.log(`Duplicate grade callback for answerId=${dto.answerId}; skipping`);
        return false;
      }

      const existing = await tx.attemptAnswer.findUnique({
        where: { id: dto.answerId },
        select: { attemptId: true },
      });
      if (!existing) {
        throw new BadRequestException(`AttemptAnswer ${dto.answerId} not found`);
      }

      await tx.attemptAnswer.update({
        where: { id: dto.answerId },
        data: {
          isCorrect: dto.isCorrect,
          gradingStatus: 'COMPLETED',
        },
      });

      const all = await tx.attemptAnswer.findMany({
        where: { attemptId: existing.attemptId },
        select: { gradingStatus: true },
      });
      const allGraded = all.every((a) => a.gradingStatus !== GradingStatus.PENDING);

      if (allGraded) {
        // Read the attempt within the tx so it reflects the isCorrect we just set.
        const attempt = await this.attemptsRepo.findById(existing.attemptId, tx);
        if (!attempt) {
          throw new BadRequestException(`QuizAttempt ${existing.attemptId} not found`);
        }
        const quiz = await this.quizzes.findById(attempt.quizId);
        if (!quiz) {
          throw new BadRequestException(`Quiz ${attempt.quizId.toString()} not found`);
        }
        await this.finalizer.finalizeAfterCallback(attempt, quiz, tx);
      }

      return true;
    });

    if (applied) {
      this.logger.log(`Grade callback applied for answerId=${dto.answerId}`);
    }
    return { answerId: dto.answerId, applied };
  }
}
