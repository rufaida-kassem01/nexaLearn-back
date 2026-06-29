import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { CoursesModule } from '../courses/courses.module';
import { EnrollmentModule } from '../enrollment/enrollment.module';
import { EventsModule } from '../events/events.module';
import { AiPipelineModule } from '../ai-pipeline/ai-pipeline.module';
import { QUIZ_ATTEMPT_REPOSITORY, QUIZ_REPOSITORY } from './domain/repositories/tokens';
import { PrismaQuizRepository } from './infrastructure/persistence/prisma-quiz.repository';
import { PrismaQuizAttemptRepository } from './infrastructure/persistence/prisma-quiz-attempt.repository';
import { QuizAttemptAutoSubmitJob } from './infrastructure/jobs/quiz-attempt-auto-submit.job';
import { LessonCourseResolver } from './application/services/lesson-course.resolver';
import { QuizGradingService } from './application/services/quiz-grading.service';
import { AttemptFinalizerService } from './application/services/attempt-finalizer.service';
import { CreateQuizUseCase } from './application/use-cases/create-quiz.use-case';
import { AddQuestionUseCase } from './application/use-cases/add-question.use-case';
import { UpdateQuestionUseCase } from './application/use-cases/update-question.use-case';
import { RemoveQuestionUseCase } from './application/use-cases/remove-question.use-case';
import { PublishQuizUseCase } from './application/use-cases/publish-quiz.use-case';
import { UnpublishQuizUseCase } from './application/use-cases/unpublish-quiz.use-case';
import { GetQuizForLessonUseCase } from './application/use-cases/get-quiz-for-lesson.use-case';
import { StartQuizAttemptUseCase } from './application/use-cases/start-quiz-attempt.use-case';
import { SubmitQuizAttemptUseCase } from './application/use-cases/submit-quiz-attempt.use-case';
import { GetAttemptResultUseCase } from './application/use-cases/get-attempt-result.use-case';
import { ListMyAttemptsUseCase } from './application/use-cases/list-my-attempts.use-case';
import { HandleAttemptGradeCallbackUseCase } from './application/use-cases/handle-attempt-grade-callback.use-case';
import { TranscriptChatUseCase } from './application/use-cases/transcript-chat.use-case';
import { ChatRateLimiterService } from './application/services/chat-rate-limiter.service';
import { AiAttemptGradeDispatchHandler } from './infrastructure/events/ai-attempt-grade-dispatch.handler';
import { InstructorQuizController } from './presentation/controllers/instructor-quiz.controller';
import { StudentQuizController } from './presentation/controllers/student-quiz.controller';
import { AttemptGradeCallbackController } from './presentation/controllers/attempt-grade-callback.controller';
import { TranscriptChatController } from './presentation/controllers/transcript-chat.controller';

@Module({
  imports: [PrismaModule, AuthModule, CoursesModule, EnrollmentModule, EventsModule, AiPipelineModule],
  controllers: [
    InstructorQuizController,
    StudentQuizController,
    AttemptGradeCallbackController,
    TranscriptChatController,
  ],
  providers: [
    // Persistence
    PrismaQuizRepository,
    { provide: QUIZ_REPOSITORY, useExisting: PrismaQuizRepository },
    PrismaQuizAttemptRepository,
    { provide: QUIZ_ATTEMPT_REPOSITORY, useExisting: PrismaQuizAttemptRepository },
    // Services
    LessonCourseResolver,
    QuizGradingService,
    AttemptFinalizerService,
    // Instructor use-cases
    CreateQuizUseCase,
    AddQuestionUseCase,
    UpdateQuestionUseCase,
    RemoveQuestionUseCase,
    PublishQuizUseCase,
    UnpublishQuizUseCase,
    // Student use-cases
    GetQuizForLessonUseCase,
    StartQuizAttemptUseCase,
    SubmitQuizAttemptUseCase,
    GetAttemptResultUseCase,
    ListMyAttemptsUseCase,
    // Callback
    HandleAttemptGradeCallbackUseCase,
    // Chat
    TranscriptChatUseCase,
    ChatRateLimiterService,
    // Event handlers
    AiAttemptGradeDispatchHandler,
    // Jobs
    QuizAttemptAutoSubmitJob,
  ],
})
export class AssessmentModule {}
