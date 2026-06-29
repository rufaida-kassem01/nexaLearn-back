import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { PipelineService } from '../../../ai-pipeline/application/services/pipeline.service';
import { EnrollmentAccessPort } from '../../../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../../../enrollment/domain/repositories/tokens';
import { EnrollmentStatus } from '../../../enrollment/domain/enrollment-status';
import { LessonCourseResolver } from '../services/lesson-course.resolver';
import { ChatRateLimiterService } from '../services/chat-rate-limiter.service';

export interface TranscriptChatInput {
  lessonId: bigint;
  userId: string;
  message: string;
}

export interface TranscriptChatOutput {
  reply: string;
}

@Injectable()
export class TranscriptChatUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pipeline: PipelineService,
    @Inject(ENROLLMENT_ACCESS_PORT) private readonly enrollment: EnrollmentAccessPort,
    private readonly lessonCourse: LessonCourseResolver,
    private readonly rateLimiter: ChatRateLimiterService,
  ) {}

  async execute(input: TranscriptChatInput): Promise<TranscriptChatOutput> {
    const courseId = await this.lessonCourse.resolveCourseId(input.lessonId);
    if (courseId == null) {
      throw new NotFoundException('Lesson not found');
    }

    const status = await this.enrollment.getEnrollmentStatus(input.userId, courseId);
    if (status !== EnrollmentStatus.ACTIVE) {
      throw new ForbiddenException('An active enrollment is required');
    }

    if (!this.rateLimiter.check(input.userId)) {
      throw new HttpException('Rate limit exceeded (20 requests/hour)', HttpStatus.TOO_MANY_REQUESTS);
    }

    const transcript = await this.prisma.transcript.findUnique({
      where: { lessonId: input.lessonId },
      select: { fullText: true },
    });
    if (!transcript) {
      throw new NotFoundException('No transcript available for this lesson');
    }

    const result = await this.pipeline.post('chat', {
      message: input.message,
      transcript: transcript.fullText,
      lessonId: input.lessonId.toString(),
    });

    if (!result.ok) {
      throw new ServiceUnavailableException('AI pipeline chat request failed');
    }

    const body = typeof result.body === 'object' && result.body !== null
      ? (result.body as Record<string, unknown>)
      : {};
    return { reply: typeof body.reply === 'string' ? body.reply : '' };
  }
}
