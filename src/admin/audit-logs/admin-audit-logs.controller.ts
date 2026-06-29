import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { AdminAuditApiKeyGuard } from './admin-audit-api-key.guard';
import { AdminAuditLogsService } from './admin-audit-logs.service';
import { AuditLogsQueryDto } from './dto/audit-logs-query.dto';
import { ApiBaseErrorDto } from '../../common/http/dto/api-envelope.dto';
import {
  AuditInsightsApiResponseDto,
  AuditLogsListApiResponseDto,
} from './dto/admin-audit-response.dto';

@ApiTags('Audit Logs')
@Controller('admin/audit-logs')
@UseGuards(AdminAuditApiKeyGuard)
@ApiHeader({
  name: 'x-admin-audit-key',
  required: false,
  description: 'Admin audit API key when ADMIN_AUDIT_API_KEY is enabled.',
})
export class AdminAuditLogsController {
  constructor(private readonly auditLogs: AdminAuditLogsService) {}

  @Get()
  @ApiOperation({
    summary: 'List audit logs',
    description: 'Returns paginated audit logs with optional query filtering.',
  })
  @ApiOkResponse({
    type: AuditLogsListApiResponseDto,
    description: 'Audit log page returned.',
  })
  @ApiBadRequestResponse({ description: 'Invalid query params.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Invalid or missing API key.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Resource not found.', type: ApiBaseErrorDto })
  list(@Query() query: AuditLogsQueryDto) {
    return this.auditLogs.findPage(query);
  }

  @Get('insights')
  @ApiOperation({
    summary: 'Get audit insights',
    description: 'Returns security and activity insight metrics for admins.',
  })
  @ApiOkResponse({
    type: AuditInsightsApiResponseDto,
    description: 'Audit insights payload returned.',
  })
  @ApiBadRequestResponse({ description: 'Bad request.', type: ApiBaseErrorDto })
  @ApiUnauthorizedResponse({ description: 'Invalid or missing API key.', type: ApiBaseErrorDto })
  @ApiForbiddenResponse({ description: 'Forbidden.', type: ApiBaseErrorDto })
  @ApiNotFoundResponse({ description: 'Resource not found.', type: ApiBaseErrorDto })
  insights() {
    return this.auditLogs.getInsights();
  }
}
