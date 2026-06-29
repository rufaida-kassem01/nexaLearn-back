import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ROLE_READER } from './application/ports/role-reader';
import { RoleReader } from './application/ports/role-reader';
import { TRANSACTION_MANAGER } from './application/ports/transaction-manager';
import { SubmitInstructorApplicationUseCase } from './application/use-cases/submit-instructor-application.use-case';
import { ApproveInstructorApplicationUseCase } from './application/use-cases/approve-instructor-application.use-case';
import { RejectInstructorApplicationUseCase } from './application/use-cases/reject-instructor-application.use-case';
import { AnalyticsQueryService } from './application/services/analytics.query.service';
import { GetCourseSummariesUseCase } from './application/use-cases/get-course-summaries.use-case';
import { GetCourseDetailAnalyticsUseCase } from './application/use-cases/get-course-detail-analytics.use-case';
import { GetLessonEngagementUseCase } from './application/use-cases/get-lesson-engagement.use-case';
import { GetRevenueBreakdownUseCase } from './application/use-cases/get-revenue-breakdown.use-case';
import { GetEnrolledStudentsUseCase } from './application/use-cases/get-enrolled-students.use-case';
import { GetQuizStatsUseCase } from './application/use-cases/get-quiz-stats.use-case';
import { INSTRUCTOR_APPLICATION_REPOSITORY } from './domain/repositories/instructor-application.repository';
import { PrismaInstructorApplicationRepository } from './infrastructure/persistence/prisma-instructor-application.repository';
import { PrismaRoleReader } from './infrastructure/access/prisma-role.reader';
import { PrismaTransactionManager } from './infrastructure/access/prisma-transaction-manager';
import { AdminInstructorController } from './presentation/controllers/admin-instructor.controller';
import { AnalyticsController } from './presentation/controllers/analytics.controller';
import { InstructorController } from './presentation/controllers/instructor.controller';
import { AdminRoleGuard } from './presentation/guards/admin-role.guard';
import { InstructorRoleGuard } from './presentation/guards/instructor-role.guard';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [InstructorController, AdminInstructorController, AnalyticsController],
  providers: [
    SubmitInstructorApplicationUseCase,
    ApproveInstructorApplicationUseCase,
    RejectInstructorApplicationUseCase,
    AnalyticsQueryService,
    GetCourseSummariesUseCase,
    GetCourseDetailAnalyticsUseCase,
    GetLessonEngagementUseCase,
    GetRevenueBreakdownUseCase,
    GetEnrolledStudentsUseCase,
    GetQuizStatsUseCase,
    InstructorRoleGuard,
    AdminRoleGuard,
    {
      provide: INSTRUCTOR_APPLICATION_REPOSITORY,
      useClass: PrismaInstructorApplicationRepository,
    },
    {
      provide: ROLE_READER,
      useClass: PrismaRoleReader,
    },
    {
      provide: RoleReader,
      useExisting: ROLE_READER,
    },
    {
      provide: TRANSACTION_MANAGER,
      useClass: PrismaTransactionManager,
    },
  ],
  exports: [InstructorRoleGuard, AdminRoleGuard, RoleReader, ROLE_READER],
})
export class InstructorModule {}
