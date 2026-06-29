import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { PrismaModule } from '../prisma/prisma.module';
import { InstructorModule } from '../instructor/instructor.module';
import { SearchModule } from '../search/search.module';
import { AdminAuditLogsController } from './audit-logs/admin-audit-logs.controller';
import { AdminAuditLogsService } from './audit-logs/admin-audit-logs.service';
import { AdminAuditApiKeyGuard } from './audit-logs/admin-audit-api-key.guard';
import { AdminCategoryController } from './search/admin-category.controller';
import { AdminDashboardController } from './dashboard/admin-dashboard.controller';

@Module({
  imports: [ConfigModule, PrismaModule, InstructorModule, SearchModule],
  controllers: [AdminAuditLogsController, AdminCategoryController, AdminDashboardController],
  providers: [AdminAuditLogsService, AdminAuditApiKeyGuard],
})
export class AdminModule {}
