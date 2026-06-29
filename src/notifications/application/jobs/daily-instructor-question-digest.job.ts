import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  NOTIFICATION_EMAIL_ADAPTER,
  NotificationEmailAdapter,
} from '../ports/notification-email.adapter';

const HOURS_48_MS = 48 * 60 * 60 * 1000;

/**
 * Sends each instructor a single daily email digest of unanswered questions —
 * threads that are unresolved, visible, older than 48h, and have no instructor
 * reply yet. Batching avoids one-email-per-question noise on busy courses.
 *
 * No cron scheduler exists in this codebase (cf. PaymentExpirationService uses
 * setInterval). This job polls hourly and fires once per UTC day at the target
 * hour, guarded by a last-run watermark so a restart never double-sends.
 */
@Injectable()
export class DailyInstructorQuestionDigestJob
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(DailyInstructorQuestionDigestJob.name);
  private timer?: NodeJS.Timeout;
  private targetHourUtc = 8;
  private lastRunYmd: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_EMAIL_ADAPTER)
    private readonly email: NotificationEmailAdapter,
  ) {}

  onModuleInit(): void {
    this.targetHourUtc = Number(process.env.DISCUSSION_DIGEST_HOUR_UTC ?? '8');
    const intervalMs = Number(
      process.env.DISCUSSION_DIGEST_INTERVAL_MS ?? `${60 * 60 * 1000}`,
    );
    this.timer = setInterval(() => void this.tick(new Date()), intervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Schedule gate: run once per UTC day at/after the target hour. */
  async tick(now: Date): Promise<void> {
    const ymd = now.toISOString().slice(0, 10);
    if (now.getUTCHours() < this.targetHourUtc || this.lastRunYmd === ymd) {
      return;
    }
    this.lastRunYmd = ymd;
    try {
      const sent = await this.runDigest(now);
      this.logger.log(`instructor_question_digest sent_emails=${sent}`);
    } catch (err) {
      this.logger.error('instructor_question_digest failed', err as Error);
    }
  }

  /** Computes and sends the digest; returns the number of emails sent. */
  async runDigest(now: Date): Promise<number> {
    const cutoff = new Date(now.getTime() - HOURS_48_MS);

    // Unanswered = unresolved, visible, older than 48h, no instructor reply.
    const stale = await this.prisma.discussionThread.findMany({
      where: {
        isResolved: false,
        isHidden: false,
        createdAt: { lt: cutoff },
        posts: { none: { isInstructorPost: true } },
      },
      select: { courseId: true },
    });
    if (stale.length === 0) return 0;

    // Count unanswered threads per course.
    const perCourse = new Map<bigint, number>();
    for (const t of stale) {
      perCourse.set(t.courseId, (perCourse.get(t.courseId) ?? 0) + 1);
    }

    // Resolve course → instructor and aggregate counts per instructor.
    const courses = await this.prisma.course.findMany({
      where: { id: { in: [...perCourse.keys()] } },
      select: { id: true, instructorId: true },
    });
    const perInstructor = new Map<string, number>();
    for (const c of courses) {
      const userId = c.instructorId.toString();
      const count = perCourse.get(c.id) ?? 0;
      perInstructor.set(userId, (perInstructor.get(userId) ?? 0) + count);
    }

    let sent = 0;
    for (const [userId, questionCount] of perInstructor) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, username: true, firstName: true },
      });
      if (!user?.email) continue;
      await this.email.sendInstructorQuestionDigest({
        to: user.email,
        instructorName: user.firstName ?? user.username,
        questionCount,
      });
      sent += 1;
    }
    return sent;
  }
}
