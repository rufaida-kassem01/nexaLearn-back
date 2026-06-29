import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { GenerationJobStatus, Prisma, QuestionType as PrismaQuestionType } from '@prisma/client';
import { validate } from 'class-validator';
import { plainToClass } from 'class-transformer';
import { PrismaService } from '../../../prisma/prisma.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { CallbackPayloadDto, QuestionDto } from '../dto/callback-payload.dto';
import { AiTranscriptReadyEvent } from '../../domain/events/transcript.events';
import { toOutboxEvent } from '../ai-pipeline-event.util';

const HANDLER_NAME = 'HandleGenerationCallbackUseCase';

export interface CallbackResult {
  jobId: string;
  applied: boolean;
}

/**
 * Application-layer use case for the AI Pipeline callback.
 *
 * One DB transaction:
 *   1. Idempotency check via projection_event_ledger (keyed on jobId).
 *   2. Upsert Transcript.
 *   3. Create Quiz (if absent) + Questions + Options with source=AI_GENERATED.
 *   4. Set GenerationJob → READY_FOR_REVIEW, Quiz.status → READY_FOR_REVIEW.
 *
 * Does NOT set isPublished — the instructor reviews and publishes manually.
 */
@Injectable()
export class HandleGenerationCallbackUseCase {
  private readonly logger = new Logger(HandleGenerationCallbackUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxPublisher,
  ) {}

  async execute(rawBody: string): Promise<CallbackResult> {
    // ── 1) Parse & validate ──────────────────────────────────────────────
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      throw new BadRequestException('Invalid JSON payload');
    }

    const dto = plainToClass(CallbackPayloadDto, parsed);
    const errors = await validate(dto);

    if (errors.length > 0) {
      const messages = errors.flatMap((e) =>
        e.constraints ? Object.values(e.constraints) : [],
      );
      // Try to set the job to FAILED so the system knows it was attempted.
      if (dto.jobId) {
        await this.setJobFailed(dto.jobId, `Validation failed: ${messages.join('; ')}`);
      }
      throw new BadRequestException(messages.join('; '));
    }

    // ── 2) Claim + apply in ONE transaction ──────────────────────────────
    // The exactly-once guard MUST live in the same transaction as the effect.
    // If it commits separately and the apply later fails, the retry is skipped
    // as a "duplicate" and the quiz/questions are never created. Claiming a
    // duplicate makes the INSERT fail, which we detect via `claimed === false`
    // and return before issuing any further statement on the (now-aborted) tx.
    const applied = await this.prisma.$transaction(async (tx) => {
      const claimed = await tryBeginProjectionEvent({
        tx,
        eventId: dto.jobId,
        handlerName: HANDLER_NAME,
      });
      if (!claimed) {
        this.logger.log(`Duplicate callback for jobId=${dto.jobId}; skipping`);
        return false;
      }

      const job = await tx.generationJob.findUnique({ where: { id: dto.jobId } });
      if (!job) {
        throw new BadRequestException(`GenerationJob ${dto.jobId} not found`);
      }

      // 2a) Pipeline-level failure: mark the job FAILED and stop. Handled
      // inside the claimed transaction so duplicate failure callbacks are
      // idempotent (the second one is skipped above instead of re-incrementing).
      if (dto.status === 'failed') {
        const reason = dto.error
          ? `[${dto.error.code}] ${dto.error.message}`
          : 'Pipeline reported failure without details';
        await tx.generationJob.update({
          where: { id: dto.jobId },
          data: {
            status: GenerationJobStatus.FAILED,
            failureReason: reason,
            attempt: { increment: 1 },
          },
        });
        return false;
      }

      // 2b) Upsert Transcript
      if (dto.transcript) {
        await tx.transcript.upsert({
          where: { lessonId: job.lessonId },
          create: {
            lessonId: job.lessonId,
            status: 'READY',
            language: dto.transcript.language,
            fullText: dto.transcript.fullText,
            segments: dto.transcript.segments as unknown as Prisma.InputJsonValue,
            vttUrl: dto.transcript.vttUrl ?? null,
          },
          update: {
            status: 'READY',
            language: dto.transcript.language,
            fullText: dto.transcript.fullText,
            segments: dto.transcript.segments as unknown as Prisma.InputJsonValue,
            vttUrl: dto.transcript.vttUrl ?? null,
          },
        });

        // Project the plain transcript text onto Lesson.transcript via the
        // outbox — the Courses context owns the `lessons` table, so we never
        // write it from here directly (bounded-context boundary). Same tx as
        // the Transcript upsert + the projection-ledger claim, so it is atomic
        // and rolls back with everything else on failure.
        await this.outbox.publish(
          tx,
          toOutboxEvent(
            new AiTranscriptReadyEvent({
              lessonId: job.lessonId.toString(),
              language: dto.transcript.language,
              fullText: dto.transcript.fullText,
            }),
          ),
        );
      }

      // 2c) Find or create Quiz for this lesson
      let quizId: bigint;
      const existingQuiz = await tx.quiz.findUnique({
        where: { lessonId: job.lessonId },
      });
      if (existingQuiz) {
        quizId = existingQuiz.id;
      } else {
        const created = await tx.quiz.create({
          data: {
            lessonId: job.lessonId,
            title: 'AI-Generated Quiz',
            status: 'READY_FOR_REVIEW',
            isPublished: false,
          },
        });
        quizId = created.id;
      }

      // 2d) Create Questions with source=AI_GENERATED
      if (dto.questions && dto.questions.length > 0) {
        for (let qi = 0; qi < dto.questions.length; qi++) {
          const q = dto.questions[qi];
          const question = await tx.question.create({
            data: {
              quizId,
              questionText: q.text!,
              type: q.type! as PrismaQuestionType,
              points: q.points!,
              orderIndex: qi,
              source: 'AI_GENERATED',
              justification: q.justification ?? null,
            },
          });

          // Create options with isCorrect derived from correctIndex
          for (let oi = 0; oi < q.options!.length; oi++) {
            await tx.questionOption.create({
              data: {
                questionId: question.id,
                optionText: q.options[oi].text,
                isCorrect: oi === q.correctIndex,
                orderIndex: oi,
              },
            });
          }
        }
      }

      // 2e) Mark GenerationJob → READY_FOR_REVIEW
      await tx.generationJob.update({
        where: { id: dto.jobId },
        data: {
          status: GenerationJobStatus.READY_FOR_REVIEW,
          externalJobId: dto.externalJobId ?? job.externalJobId,
        },
      });

      // 2f) Mark Quiz.status → READY_FOR_REVIEW
      await tx.quiz.update({
        where: { id: quizId },
        data: { status: 'READY_FOR_REVIEW' },
      });

      return true;
    });

    if (applied) {
      this.logger.log(`GenerationJob ${dto.jobId} → READY_FOR_REVIEW`);
    }
    return { jobId: dto.jobId, applied };
  }

  private async setJobFailed(jobId: string, reason: string): Promise<void> {
    try {
      await this.prisma.generationJob.update({
        where: { id: jobId },
        data: {
          status: GenerationJobStatus.FAILED,
          failureReason: reason,
          attempt: { increment: 1 },
        },
      });
    } catch {
      this.logger.warn(`Could not set GenerationJob ${jobId} to FAILED; it may not exist`);
    }
  }
}
