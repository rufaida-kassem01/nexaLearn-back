import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CoursesModule } from '../courses/courses.module';
import { LESSON_PROGRESS_REPOSITORY } from './domain/repositories/tokens';
import { PrismaLessonProgressRepository } from './infrastructure/persistence/prisma-lesson-progress.repository';
import { UpdateLessonProgressUseCase } from './application/use-cases/update-lesson-progress.use-case';
import { GetLessonProgressUseCase } from './application/use-cases/get-lesson-progress.use-case';
import { ProgressController } from './presentation/progress.controller';
import { ProgressProjectionsHandler } from './infrastructure/events/progress-projections.handler';
import { CourseProgressQueryService } from './application/services/course-progress.query';
import { ResumeQueryService } from './application/services/resume.query';
import { GetCourseProgressUseCase } from './application/use-cases/get-course-progress.use-case';
import { GetResumeUseCase } from './application/use-cases/get-resume.use-case';

@Module({
  imports: [PrismaModule, CoursesModule],
  controllers: [ProgressController],
  providers: [
    PrismaLessonProgressRepository,
    { provide: LESSON_PROGRESS_REPOSITORY, useExisting: PrismaLessonProgressRepository },
    UpdateLessonProgressUseCase,
    GetLessonProgressUseCase,
    ProgressProjectionsHandler,
    CourseProgressQueryService,
    ResumeQueryService,
    GetCourseProgressUseCase,
    GetResumeUseCase,
  ],
  exports: [UpdateLessonProgressUseCase, GetLessonProgressUseCase],
})
export class ProgressModule {}

