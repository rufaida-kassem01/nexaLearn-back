import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GenerationJobStatus } from '@prisma/client';
import { DomainEvent, InProcessDomainEventDispatcher } from '../../../events/in-process-domain-event-dispatcher';
import { PipelineService } from '../../../ai-pipeline/application/services/pipeline.service';
import { INTERNAL_ROUTES, internalApiPath } from '../../../ai-pipeline/internal-routes';
import { PrismaService } from '../../../prisma/prisma.service';

/**
 * Outbox event handler for `media.ai.generation_requested`.
 *
 * Dispatches a POST to the AI Pipeline's `/jobs` endpoint (HMAC signed by the
 * shared {@link PipelineService}), then transitions the GenerationJob and Quiz
 * to PROCESSING on success. Permanent errors (4xx) set the job to FAILED;
 * transient errors (network/timeout, 5xx) are rethrown so the outbox dispatcher
 * retries with backoff.
 */
@Injectable()
export class AiGenerationDispatchHandler implements OnModuleInit {
  private readonly logger = new Logger(AiGenerationDispatchHandler.name);
  private readonly callbackUrl: string;

  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
    private readonly pipeline: PipelineService,
    private readonly config: ConfigService,
  ) {
    const appUrl = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    this.callbackUrl =
      appUrl.replace(/\/+$/, '') + internalApiPath(INTERNAL_ROUTES.quizGenerationCallback);
  }

  onModuleInit(): void {
    this.dispatcher.register('media.ai.generation_requested', (e) => this.handle(e));
  }

  private async handle(event: DomainEvent): Promise<void> {
    const props = (event as { props?: Record<string, unknown> }).props;
    if (!props) {
      this.logger.warn('AiGenerationRequestedEvent missing props, skipping');
      return;
    }

    const jobId = props.jobId as string;
    const lessonId = props.lessonId as string;
    const muxMp4Url = props.muxMp4Url as string;

    if (!jobId || !lessonId || !muxMp4Url) {
      this.logger.warn(`Invalid AiGenerationRequestedEvent payload, jobId=${jobId ?? '(missing)'}`);
      return;
    }

    const res = await this.pipeline.post('jobs', {
      jobId,
      lessonId,
      muxMp4Url,
      callbackUrl: this.callbackUrl,
      language: 'auto',
      options: { maxQuestions: 10, questionTypes: ['MULTIPLE_CHOICE', 'TRUE_FALSE'] },
    });

    if (res.status === 202 || res.status === 409) {
      // 409 = duplicate jobId; the pipeline already has it — treat as accepted.
      const data = (res.body ?? {}) as { externalJobId?: string };
      await this.onAccepted(jobId, lessonId, data.externalJobId);
    } else if (res.status >= 400 && res.status < 500) {
      await this.onPermanentFailure(jobId, res.body);
    } else {
      // status 0 (network/timeout, per PipelineService) or 5xx → retryable.
      throw new Error(`Pipeline /jobs returned ${res.status}`);
    }
  }

  private async onAccepted(
    jobId: string,
    lessonId: string,
    externalJobId: string | undefined,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const updateData: Record<string, unknown> = {
        status: GenerationJobStatus.PROCESSING,
      };
      if (externalJobId) {
        updateData.externalJobId = externalJobId;
      }
      await tx.generationJob.update({
        where: { id: jobId },
        data: updateData,
      });

      const quiz = await tx.quiz.findUnique({
        where: { lessonId: BigInt(lessonId) },
        select: { id: true },
      });
      if (quiz) {
        await tx.quiz.update({
          where: { id: quiz.id },
          data: { status: 'PROCESSING' },
        });
      }
    });
    this.logger.log(
      `GenerationJob ${jobId} dispatched → PROCESSING; externalJobId=${externalJobId ?? '(none)'}`,
    );
  }

  private async onPermanentFailure(jobId: string, body: unknown): Promise<void> {
    const message =
      (body as { error?: { message?: string } })?.error?.message ?? 'Pipeline rejected the job';
    await this.prisma.generationJob.update({
      where: { id: jobId },
      data: {
        status: GenerationJobStatus.FAILED,
        failureReason: message,
        attempt: { increment: 1 },
      },
    });
    this.logger.warn(`GenerationJob ${jobId} permanently failed: ${message}`);
    // Do NOT throw — the outbox will mark this event as processed.
  }
}
