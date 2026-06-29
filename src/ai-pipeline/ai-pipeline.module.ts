import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { HmacSignatureService } from './application/services/hmac-signature.service';
import { PipelineService } from './application/services/pipeline.service';
import { PipelineHmacGuard } from './presentation/guards/pipeline-hmac.guard';
import { GenerationJobStatusController } from './presentation/controllers/generation-job-status.controller';
import { GenerationCallbackController } from './presentation/controllers/generation-callback.controller';
import { HandleGenerationCallbackUseCase } from './application/use-cases/handle-generation-callback.use-case';

/**
 * AI Pipeline integration module.
 *
 * Provides HMAC signature utilities, guards, poll-fallback endpoints,
 * and the results callback handler for the AI Pipeline integration.
 *
 * Validates pipeline configuration at startup.
 */
@Module({
  imports: [PrismaModule],
  controllers: [GenerationJobStatusController, GenerationCallbackController],
  providers: [
    HmacSignatureService,
    PipelineService,
    PipelineHmacGuard,
    HandleGenerationCallbackUseCase,
  ],
  exports: [HmacSignatureService, PipelineService, PipelineHmacGuard],
})
export class AiPipelineModule implements OnModuleInit {
  private readonly logger = new Logger(AiPipelineModule.name);

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const requiredKeys = [
      'PIPELINE_HMAC_SECRET',
      'PIPELINE_BASE_URL',
    ] as const;
    for (const key of requiredKeys) {
      this.config.getOrThrow<string>(key);
    }
    const timeout = this.config.get<string>('PIPELINE_TIMEOUT_MS') ?? '10000';
    this.logger.log(
      `AiPipelineModule initialised: baseUrl=${this.config.get('PIPELINE_BASE_URL')}, timeout=${timeout}ms`,
    );
  }
}
