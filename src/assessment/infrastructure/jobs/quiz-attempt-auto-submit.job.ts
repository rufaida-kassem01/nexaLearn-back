import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type { QuizRepository } from '../../domain/repositories/quiz.repository';
import type { QuizAttemptRepository } from '../../domain/repositories/quiz-attempt.repository';
import { QUIZ_ATTEMPT_REPOSITORY, QUIZ_REPOSITORY } from '../../domain/repositories/tokens';
import { AttemptFinalizerService } from '../../application/services/attempt-finalizer.service';

const DEFAULT_INTERVAL_MS = 60_000; // 1 min
const GRACE_MS = 30_000; // auto-submit only 30s past expiry

/**
 * Auto-submits expired in-progress attempts. Finds IN_PROGRESS attempts whose
 * expiresAt is older than (now - 30s) and finalizes each with the answers
 * already recorded. Follows the project's setInterval-in-onModuleInit job
 * precedent (VideoAssetTimeoutJob / OutboxDispatcher) — no @nestjs/schedule.
 */
@Injectable()
export class QuizAttemptAutoSubmitJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QuizAttemptAutoSubmitJob.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(QUIZ_ATTEMPT_REPOSITORY) private readonly attempts: QuizAttemptRepository,
    @Inject(QUIZ_REPOSITORY) private readonly quizzes: QuizRepository,
    private readonly finalizer: AttemptFinalizerService,
  ) {}

  onModuleInit(): void {
    const intervalMs = Number(
      process.env.QUIZ_AUTO_SUBMIT_INTERVAL_MS ?? String(DEFAULT_INTERVAL_MS),
    );
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    try {
      const cutoff = new Date(Date.now() - GRACE_MS);
      const timedOut = await this.attempts.findTimedOut(cutoff);
      for (const attempt of timedOut) {
        try {
          const quiz = await this.quizzes.findById(attempt.quizId);
          if (!quiz) {
            this.logger.warn(
              `auto_submit_skip_no_quiz attemptId=${attempt.id} quizId=${attempt.quizId.toString()}`,
            );
            continue;
          }
          await this.finalizer.finalize(attempt, quiz);
          this.logger.log(
            `quiz_attempt_auto_submitted attemptId=${attempt.id} score=${attempt.score} passed=${attempt.isPassed}`,
          );
        } catch (err) {
          // A concurrent manual submit may have advanced the attempt; skip and continue.
          this.logger.debug(`skip auto-submit for attemptId=${attempt.id}: ${String(err)}`);
        }
      }
    } catch (err) {
      this.logger.error('QuizAttemptAutoSubmitJob tick failed', err as Error);
    }
  }
}
