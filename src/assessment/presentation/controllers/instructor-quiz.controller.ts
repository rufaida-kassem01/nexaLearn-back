import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CourseOwnerGuard } from '../../../courses/presentation/guards/course-owner.guard';
import { CurrentUser } from '../../../auth/presentation/decorators/current-user.decorator';
import { CreateQuizUseCase } from '../../application/use-cases/create-quiz.use-case';
import { AddQuestionUseCase } from '../../application/use-cases/add-question.use-case';
import { UpdateQuestionUseCase } from '../../application/use-cases/update-question.use-case';
import { RemoveQuestionUseCase } from '../../application/use-cases/remove-question.use-case';
import { PublishQuizUseCase } from '../../application/use-cases/publish-quiz.use-case';
import { UnpublishQuizUseCase } from '../../application/use-cases/unpublish-quiz.use-case';
import { GetQuizForLessonUseCase } from '../../application/use-cases/get-quiz-for-lesson.use-case';
import {
  AddQuestionDto,
  CreateQuizDto,
  UpdateQuestionDto,
} from '../dtos/quiz-request.dtos';

/**
 * Instructor quiz authoring. The whole controller is gated by CourseOwnerGuard,
 * so every action is already authorized to the course owner (or an admin).
 */
@ApiTags('Quiz (instructor)')
@ApiBearerAuth('bearer')
@UseGuards(CourseOwnerGuard)
@Controller('courses/:courseId/lessons/:lessonId/quiz')
export class InstructorQuizController {
  constructor(
    private readonly createQuiz: CreateQuizUseCase,
    private readonly addQuestion: AddQuestionUseCase,
    private readonly updateQuestion: UpdateQuestionUseCase,
    private readonly removeQuestion: RemoveQuestionUseCase,
    private readonly publishQuiz: PublishQuizUseCase,
    private readonly unpublishQuiz: UnpublishQuizUseCase,
    private readonly getQuiz: GetQuizForLessonUseCase,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create the quiz for a lesson' })
  @ApiParam({ name: 'courseId', example: '101' })
  @ApiParam({ name: 'lessonId', example: '5001' })
  async create(
    @Param('courseId') courseIdRaw: string,
    @Param('lessonId') lessonIdRaw: string,
    @Body() dto: CreateQuizDto,
    @CurrentUser() user: { sub: string },
  ) {
    return this.createQuiz.execute({
      instructorId: user.sub,
      courseId: this.bigId(courseIdRaw, 'courseId'),
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      title: dto.title,
      description: dto.description ?? null,
      passingScore: dto.passingScore,
      timeLimitMins: dto.timeLimitMins ?? null,
      maxAttempts: dto.maxAttempts ?? null,
    });
  }

  @Get()
  @ApiOperation({ summary: 'Get the full quiz structure (instructor view, with answer key)' })
  async get(
    @Param('lessonId') lessonIdRaw: string,
    @CurrentUser() user: { sub: string },
  ) {
    return this.getQuiz.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      userId: user.sub,
    });
  }

  @Post('questions')
  @ApiOperation({ summary: 'Add a question (DRAFT quizzes only)' })
  async addQ(
    @Param('lessonId') lessonIdRaw: string,
    @Body() dto: AddQuestionDto,
    @CurrentUser() user: { sub: string },
  ) {
    return this.addQuestion.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      instructorId: user.sub,
      questionText: dto.questionText,
      type: dto.type,
      points: dto.points,
      orderIndex: dto.orderIndex,
      options: dto.options,
    });
  }

  @Patch('questions/:questionId')
  @ApiOperation({ summary: 'Replace a question (DRAFT quizzes only)' })
  async updateQ(
    @Param('lessonId') lessonIdRaw: string,
    @Param('questionId') questionIdRaw: string,
    @Body() dto: UpdateQuestionDto,
    @CurrentUser() user: { sub: string },
  ) {
    return this.updateQuestion.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      instructorId: user.sub,
      questionId: this.bigId(questionIdRaw, 'questionId'),
      questionText: dto.questionText,
      type: dto.type,
      points: dto.points,
      options: dto.options,
    });
  }

  @Delete('questions/:questionId')
  @ApiOperation({ summary: 'Remove a question (DRAFT quizzes only)' })
  async removeQ(
    @Param('lessonId') lessonIdRaw: string,
    @Param('questionId') questionIdRaw: string,
    @CurrentUser() user: { sub: string },
  ) {
    return this.removeQuestion.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      instructorId: user.sub,
      questionId: this.bigId(questionIdRaw, 'questionId'),
    });
  }

  @Post('publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish the quiz (enforces the content gate)' })
  async publish(
    @Param('courseId') courseIdRaw: string,
    @Param('lessonId') lessonIdRaw: string,
    @CurrentUser() user: { sub: string },
  ) {
    return this.publishQuiz.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      instructorId: user.sub,
      courseId: this.bigId(courseIdRaw, 'courseId'),
    });
  }

  @Post('unpublish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Unpublish the quiz (back to DRAFT for editing)' })
  async unpublish(
    @Param('lessonId') lessonIdRaw: string,
    @CurrentUser() user: { sub: string },
  ) {
    return this.unpublishQuiz.execute({
      lessonId: this.bigId(lessonIdRaw, 'lessonId'),
      instructorId: user.sub,
    });
  }

  private bigId(value: string, field: string): bigint {
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${field} must be a numeric string.`);
    }
    return BigInt(value);
  }
}
