import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../../auth/presentation/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../../../auth/presentation/guards/optional-jwt-auth.guard';
import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { GetQuizForLessonUseCase } from '../../application/use-cases/get-quiz-for-lesson.use-case';
import { StartQuizAttemptUseCase } from '../../application/use-cases/start-quiz-attempt.use-case';
import { SubmitQuizAttemptUseCase } from '../../application/use-cases/submit-quiz-attempt.use-case';
import { GetAttemptResultUseCase } from '../../application/use-cases/get-attempt-result.use-case';
import { ListMyAttemptsUseCase } from '../../application/use-cases/list-my-attempts.use-case';
import { SubmitQuizAttemptDto } from '../dtos/quiz-request.dtos';

/**
 * Student-facing quiz access. Quiz structure is readable with an optional token
 * (the use-case still requires an active enrollment for questions); all attempt
 * actions require authentication.
 */
@ApiTags('Quiz (student)')
@Controller('lessons/:lessonId/quiz')
export class StudentQuizController {
  constructor(
    private readonly getQuiz: GetQuizForLessonUseCase,
    private readonly startAttempt: StartQuizAttemptUseCase,
    private readonly submitAttempt: SubmitQuizAttemptUseCase,
    private readonly getResult: GetAttemptResultUseCase,
    private readonly listAttempts: ListMyAttemptsUseCase,
  ) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Get the quiz structure (no answer key)' })
  @ApiParam({ name: 'lessonId', example: '5001' })
  async get(
    @Param('lessonId') lessonIdRaw: string,
    @CurrentUser() user: { sub: string } | undefined,
  ) {
    return this.getQuiz.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      userId: user?.sub ?? null,
    });
  }

  @Post('attempt')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Start (or resume) an attempt' })
  async start(
    @Param('lessonId') lessonIdRaw: string,
    @CurrentUser() user: { sub: string },
  ) {
    return this.startAttempt.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      userId: user.sub,
    });
  }

  @Post('attempt/:attemptId/submit')
  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Submit answers and grade the attempt' })
  async submit(
    @Param('attemptId') attemptId: string,
    @Body() dto: SubmitQuizAttemptDto,
    @CurrentUser() user: { sub: string },
  ) {
    return this.submitAttempt.execute({
      attemptId,
      userId: user.sub,
      answers: dto.answers.map((a) => ({
        questionId: a.questionId,
        selectedOptionId: a.selectedOptionId ?? null,
        textAnswer: a.textAnswer ?? null,
      })),
    });
  }

  @Get('attempts')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: "List the caller's attempt history for this quiz" })
  async myAttempts(
    @Param('lessonId') lessonIdRaw: string,
    @CurrentUser() user: { sub: string },
  ) {
    return this.listAttempts.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      userId: user.sub,
    });
  }

  @Get('attempt/:attemptId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Get a single attempt result' })
  async result(
    @Param('attemptId') attemptId: string,
    @CurrentUser() user: { sub: string },
  ) {
    return this.getResult.execute({ attemptId, userId: user.sub });
  }

  private bigId(value: string, field: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${field} must be a numeric string.`);
    }
    return BigInt(value);
  }
}
