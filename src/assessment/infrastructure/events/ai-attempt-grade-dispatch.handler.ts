import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DomainEvent,
  InProcessDomainEventDispatcher,
} from '../../../events/in-process-domain-event-dispatcher';
import { PipelineService } from '../../../ai-pipeline/application/services/pipeline.service';
import { INTERNAL_ROUTES, internalApiPath } from '../../../ai-pipeline/internal-routes';

/**
 * Outbox handler for `assessment.shortanswer.grade_requested`.
 *
 * POSTs the SHORT_ANSWER answer to the AI pipeline's `grade` endpoint (HMAC
 * signed by {@link PipelineService}). This replaces the previous fire-and-forget
 * `pipeline.post(...).catch(() => {})` in the submit use-case: delivery is now
 * durable and retried with backoff by the outbox dispatcher.
 *
 * Transient failures (network/timeout, 5xx) are rethrown so the outbox retries.
 * Permanent failures (4xx) are logged and swallowed so the event is not retried
 * forever — the answer simply stays PENDING for manual review.
 */
@Injectable()
export class AiAttemptGradeDispatchHandler implements OnModuleInit {
  private readonly logger = new Logger(AiAttemptGradeDispatchHandler.name);
  private readonly callbackUrl: string;

  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly pipeline: PipelineService,
    private readonly config: ConfigService,
  ) {
    const appUrl = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    this.callbackUrl =
      appUrl.replace(/\/+$/, '') + internalApiPath(INTERNAL_ROUTES.attemptGradeCallback);
  }

  onModuleInit(): void {
    this.dispatcher.register('assessment.shortanswer.grade_requested', (e) =>
      this.handle(e),
    );
  }

  private async handle(event: DomainEvent): Promise<void> {
    const props = (event as { props?: Record<string, unknown> }).props;
    if (!props) {
      this.logger.warn('ShortAnswerGradeRequestedEvent missing props, skipping');
      return;
    }

    const answerId = props.answerId as string;
    const questionId = props.questionId as string;
    const questionText = props.questionText as string;
    const textAnswer = props.textAnswer as string;

    if (!answerId) {
      this.logger.warn('ShortAnswerGradeRequestedEvent missing answerId, skipping');
      return;
    }

    const res = await this.pipeline.post('grade', {
      answerId,
      questionId,
      questionText,
      textAnswer,
      callbackUrl: this.callbackUrl,
    });

    if (res.ok) {
      this.logger.log(`Dispatched SHORT_ANSWER grade request for answerId=${answerId}`);
      return;
    }

    // status 0 = network error/timeout (see PipelineService); >= 500 = server error.
    const transient = res.status === 0 || res.status >= 500;
    if (transient) {
      throw new Error(
        `Pipeline grade dispatch failed (status=${res.status}) for answerId=${answerId}; will retry`,
      );
    }

    this.logger.error(
      `Pipeline grade dispatch permanently failed (status=${res.status}) for answerId=${answerId}; answer stays PENDING`,
    );
  }
}
