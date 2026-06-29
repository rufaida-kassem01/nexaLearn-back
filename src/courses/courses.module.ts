import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CoursePort } from '../enrollment/domain/ports/course.port';
import { EnrollmentAccessPort } from '../enrollment/domain/ports/enrollment-access.port';
import { ENROLLMENT_ACCESS_PORT } from '../enrollment/domain/repositories/tokens';
import { PrismaModule } from '../prisma/prisma.module';
import { CourseAuditEventsHandler } from './application/events/course-audit-events.handler';
import { LessonTranscriptProjectionHandler } from './infrastructure/events/lesson-transcript-projection.handler';
import { CourseOwnerGuard } from './presentation/guards/course-owner.guard';
import { AddLessonUseCase } from './application/use-cases/add-lesson.use-case';
import { AddModuleUseCase } from './application/use-cases/add-module.use-case';
import { CreateCourseUseCase } from './application/use-cases/create-course.use-case';
import { GetCourseUseCase } from './application/use-cases/get-course.use-case';
import { ListCoursesUseCase } from './application/use-cases/list-courses.use-case';
import { PublishCourseUseCase } from './application/use-cases/publish-course.use-case';
import { ReorderLessonsUseCase } from './application/use-cases/reorder-lessons.use-case';
import { ReorderModulesUseCase } from './application/use-cases/reorder-modules.use-case';
import { GetCourseContentForUserUseCase } from './application/use-cases/get-course-content-for-user.use-case';
import { GetLessonForUserUseCase } from './application/use-cases/get-lesson-for-user.use-case';
import { AccessContextBuilder } from './application/services/access-context.builder';
import { CourseAccessService } from './application/services/course-access.service';
import { CourseContentQueryService } from './application/services/course-content-query.service';
import { CourseProgressReadModelService } from './application/services/course-progress-read-model.service';
import { infrastructureProviders } from './infrastructure/courses-infrastructure.providers';
import { PrismaUserAdminReader } from './infrastructure/access/prisma-user-admin.reader';
import { CoursePortAdapter } from './infrastructure/adapters/course-port.adapter';
import { CourseRatingWriteAdapter } from './infrastructure/adapters/course-rating-write.adapter';
import { CourseRatingWritePort, COURSE_RATING_WRITE_PORT } from './domain/ports/course-rating-write.port';
import { CoursesController } from './presentation/controllers/courses.controller';
import { LessonsController } from './presentation/controllers/lessons.controller';
import { COURSE_REPOSITORY } from './domain/repositories/tokens';
import { IDEMPOTENCY_STORE } from './application/services/idempotency-store';

@Global()
@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [CoursesController, LessonsController],
  providers: [
    CreateCourseUseCase,
    AddModuleUseCase,
    AddLessonUseCase,
    GetCourseUseCase,
    ListCoursesUseCase,
    PublishCourseUseCase,
    ReorderModulesUseCase,
    ReorderLessonsUseCase,
    CourseAccessService,
    CourseContentQueryService,
    PrismaUserAdminReader,
    AccessContextBuilder,
    CourseProgressReadModelService,
    GetCourseContentForUserUseCase,
    GetLessonForUserUseCase,
    PrismaUserAdminReader,
    CourseOwnerGuard,
    CourseAuditEventsHandler,
    LessonTranscriptProjectionHandler,
    CoursePortAdapter,
    { provide: CoursePort, useExisting: CoursePortAdapter },
    CourseRatingWriteAdapter,
    { provide: COURSE_RATING_WRITE_PORT, useExisting: CourseRatingWriteAdapter },
    ...infrastructureProviders,
  ],
  exports: [
    CoursePort,
    COURSE_RATING_WRITE_PORT,
    COURSE_REPOSITORY,
    IDEMPOTENCY_STORE,
    CourseAccessService,
    AccessContextBuilder,
    CreateCourseUseCase,
    AddModuleUseCase,
    AddLessonUseCase,
    GetCourseUseCase,
    ListCoursesUseCase,
    PublishCourseUseCase,
    ReorderModulesUseCase,
    ReorderLessonsUseCase,
    GetCourseContentForUserUseCase,
    GetLessonForUserUseCase,
    PrismaUserAdminReader,
    CourseOwnerGuard,
  ],
})
export class CoursesModule {}
