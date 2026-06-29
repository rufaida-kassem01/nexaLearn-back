import {
  Controller,
  Headers,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { PipelineHmacGuard } from '../../../ai-pipeline/presentation/guards/pipeline-hmac.guard';
import { INTERNAL_ROUTES } from '../../../ai-pipeline/internal-routes';
import { HandleAttemptGradeCallbackUseCase } from '../../application/use-cases/handle-attempt-grade-callback.use-case';
import type { Request } from 'express';

@ApiTags('Internal')
// The global prefix `api/v1` is prepended by Nest (see main.ts); INTERNAL_ROUTES
// holds the prefix-relative path so the controller, raw-body middleware and the
// outbound callback URL never drift out of sync.
@Controller(INTERNAL_ROUTES.attemptGradeCallback)
export class AttemptGradeCallbackController {
  constructor(
    private readonly useCase: HandleAttemptGradeCallbackUseCase,
  ) {}

  @Post()
  @HttpCode(200)
  @UseGuards(PipelineHmacGuard)
  @ApiOperation({
    summary: 'Receive AI pipeline grading result for a SHORT_ANSWER',
    description: 'Idempotent by answerId. HMAC-guarded — not accessible with user JWT.',
  })
  @ApiOkResponse({
    schema: { example: { success: true, data: { answerId: 'a1b2…', applied: true }, error: null } },
  })
  @ApiBadRequestResponse({ description: 'Invalid payload or answer not found.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid HMAC signature.' })
  async handle(
    @Req() req: Request,
    @Headers('content-type') _contentType: string,
  ) {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : Buffer.from(JSON.stringify(req.body ?? {})).toString('utf8');
    // The global ApiResponseInterceptor wraps this into { success, data, error }.
    return this.useCase.execute(rawBody);
  }
}
