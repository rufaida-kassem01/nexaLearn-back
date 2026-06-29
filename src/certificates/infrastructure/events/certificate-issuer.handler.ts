import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { InProcessDomainEventDispatcher, DomainEvent } from '../../../events/in-process-domain-event-dispatcher';
import { PrismaService } from '../../../prisma/prisma.service';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import {
  validateEventProps,
  warnInvalidEvent,
} from '../../../common/events/event-contract-validator';
import { generateVerificationCode } from '../../application/utils/verification-code.util';
import { CertificateIssuedEvent } from '../../domain/events/certificate.events';

@Injectable()
export class CertificateIssuerHandler implements OnModuleInit {
  private readonly logger = new Logger(CertificateIssuerHandler.name);

  constructor(
    private readonly dispatcher: InProcessDomainEventDispatcher,
    private readonly prisma: PrismaService,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    // Two triggers gate on the same condition (all lessons done AND all published
    // quizzes passed). Whichever becomes true last issues the certificate; the
    // projection ledger + unique(userId,courseId) make the other a no-op.
    this.dispatcher.register('progress.course.completed', (e) => this.onCourseCompleted(e));
    this.dispatcher.register('assessment.quiz.attempt_passed', (e) => this.onQuizPassed(e));
  }

  private async onCourseCompleted(event: DomainEvent): Promise<void> {
    const props = (event as { props?: unknown }).props as {
      userId: string;
      courseId: string;
      completedAt: string;
    };
    const v = validateEventProps(props, {
      userId: 'string',
      courseId: 'string',
      completedAt: 'isoDate',
    });
    if (!v.valid) {
      warnInvalidEvent(event.eventName, v.reason ?? 'invalid payload');
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'CertificateIssuerHandler.onCourseCompleted',
      });
      if (!ok) return;

      await this.tryIssue(tx, {
        userId: props.userId,
        courseId: BigInt(props.courseId),
        completedAt: new Date(props.completedAt),
      });
    });
  }

  /**
   * A quiz pass can be the LAST thing that completes a course's requirements
   * (lessons finished earlier, certificate was blocked pending quizzes). Re-run
   * issuance — but only if the course's lessons are already complete, signalled
   * by CourseProgressView.courseCompletedEmitted. Otherwise lessons are still
   * pending and onCourseCompleted will fire later.
   */
  private async onQuizPassed(event: DomainEvent): Promise<void> {
    const props = (event as { props?: unknown }).props as {
      userId: string;
      courseId: string;
    };
    const v = validateEventProps(props, { userId: 'string', courseId: 'string' });
    if (!v.valid) {
      warnInvalidEvent(event.eventName, v.reason ?? 'invalid payload');
      return;
    }
    const userId = props.userId;
    const courseId = BigInt(props.courseId);

    await this.prisma.$transaction(async (tx) => {
      const progress = await tx.courseProgressView.findUnique({
        where: { userId_courseId: { userId, courseId } },
        select: { courseCompletedEmitted: true },
      });
      if (!progress?.courseCompletedEmitted) {
        // Lessons not finished yet; certificate will be evaluated on course completion.
        return;
      }

      const ok = await tryBeginProjectionEvent({
        tx,
        eventId: event.id,
        handlerName: 'CertificateIssuerHandler.onQuizPassed',
      });
      if (!ok) return;

      await this.tryIssue(tx, { userId, courseId, completedAt: new Date() });
    });
  }

  /**
   * Shared issuance path. Returns early (without issuing) if the course has
   * published quizzes the student has not all passed. A course with no published
   * quizzes passes the gate trivially.
   */
  private async tryIssue(
    tx: Prisma.TransactionClient,
    input: { userId: string; courseId: bigint; completedAt: Date },
  ): Promise<void> {
    const { userId, courseId } = input;

    if (!(await this.allPublishedQuizzesPassed(tx, userId, courseId))) {
      this.logger.log(
        `certificate_blocked_pending_quizzes userId=${userId} courseId=${courseId.toString()}`,
      );
      return;
    }

    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { username: true, firstName: true, lastName: true },
    });
    const course = await tx.course.findFirst({
      where: { id: courseId },
      select: { title: true, instructorId: true },
    });
    const instructorProfile = course
      ? await tx.instructorProfile.findUnique({
          where: { userId: course.instructorId.toString() },
          select: { displayName: true },
        })
      : null;
    const instructorUser = course
      ? await tx.user.findUnique({
          where: { id: course.instructorId.toString() },
          select: { username: true, firstName: true, lastName: true },
        })
      : null;

    const studentName = this.resolveName(user) ?? 'Unknown Student';
    const courseName = course?.title ?? 'Unknown Course';
    const instructorName =
      instructorProfile?.displayName?.trim() ||
      this.resolveName(instructorUser) ||
      'Unknown Instructor';

    const id = randomUuid();
    const verificationCode = generateVerificationCode();

    const cert = await tx.certificate.upsert({
      where: { userId_courseId: { userId, courseId } },
      create: {
        id,
        userId,
        courseId,
        issuedAt: input.completedAt,
        verificationCode,
        certificateUrl: this.buildVerificationUrl(verificationCode),
        studentName,
        courseName,
        instructorName,
      },
      update: {},
    });

    const issuedEvent = new CertificateIssuedEvent({
      certificateId: cert.id,
      userId,
      courseId: courseId.toString(),
      verificationCode: cert.verificationCode,
      studentName: cert.studentName ?? studentName,
      courseName: cert.courseName ?? courseName,
      verificationUrl: this.buildVerificationUrl(cert.verificationCode),
      issuedAt: cert.issuedAt.toISOString(),
    });
    await this.outboxPublisher.publish(tx, toOutboxEvent(issuedEvent));
  }

  /** True if the course has no published quizzes, or the student has passed all of them. */
  private async allPublishedQuizzesPassed(
    tx: Prisma.TransactionClient,
    userId: string,
    courseId: bigint,
  ): Promise<boolean> {
    const publishedQuizzes = await tx.quiz.findMany({
      where: { isPublished: true, isDeleted: false, lesson: { module: { courseId } } },
      select: { id: true },
    });
    if (publishedQuizzes.length === 0) return true;

    const passedAttempts = await tx.quizAttempt.findMany({
      where: {
        quizId: { in: publishedQuizzes.map((q) => q.id) },
        userId,
        isPassed: true,
      },
      select: { quizId: true },
    });
    const passedQuizIds = new Set(passedAttempts.map((a) => a.quizId.toString()));
    return publishedQuizzes.every((q) => passedQuizIds.has(q.id.toString()));
  }

  private resolveName(
    user: { username: string; firstName: string | null; lastName: string | null } | null,
  ): string | null {
    if (!user) return null;
    const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
    return full || user.username || null;
  }

  private buildVerificationUrl(verificationCode: string): string {
    const base = this.config.get<string>('APP_URL') ?? 'http://localhost:3000';
    return `${base}/certificates/${verificationCode}/verify`;
  }
}

function randomUuid(): string {
  const { randomUUID } = require('node:crypto') as typeof import('node:crypto');
  return randomUUID();
}

/** Domain events carry typed members but no index signature; the OutboxPublisher
 *  expects a loose record. Same widening the progress/review handlers do. */
function toOutboxEvent(event: {
  id: string;
  eventName: string;
}): { id: string; eventName: string; [key: string]: unknown } {
  return event as unknown as { id: string; eventName: string; [key: string]: unknown };
}
