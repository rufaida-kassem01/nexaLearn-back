import {
  BadRequestException,
  Controller,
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
import type { Request } from 'express';
import { PipelineHmacGuard } from '../guards/pipeline-hmac.guard';
import {
  CallbackResult,
  HandleGenerationCallbackUseCase,
} from '../../application/use-cases/handle-generation-callback.use-case';
import { INTERNAL_ROUTES } from '../../internal-routes';

@ApiTags('Internal')
@Controller(INTERNAL_ROUTES.quizGenerationCallback)
export class GenerationCallbackController {
  constructor(private readonly useCase: HandleGenerationCallbackUseCase) {}

  @Post()
  @HttpCode(200)
  @UseGuards(PipelineHmacGuard)
  @ApiOperation({
    summary: 'AI Pipeline results callback',
    description:
      'Receives the completed transcript and AI-generated questions from the pipeline. ' +
      'Idempotent by jobId. HMAC-guarded — not accessible with user JWT.',
  })
  @ApiOkResponse({
    schema: { example: { success: true, data: { jobId: 'b1c1f0e2-…', applied: true }, error: null } },
  })
  @ApiBadRequestResponse({ description: 'Invalid payload or job not found.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid HMAC signature.' })
  async callback(@Req() req: Request): Promise<CallbackResult> {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : Buffer.from(JSON.stringify(req.body ?? {})).toString('utf8');

    if (!rawBody) {
      throw new BadRequestException('Empty request body');
    }

    // The global ApiResponseInterceptor wraps this into { success, data, error }.
    return this.useCase.execute(rawBody);
  }
}
