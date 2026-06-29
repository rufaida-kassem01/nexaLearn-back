import { Controller, Headers, Post, Req } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { HandleMuxWebhookUseCase } from '../../application/use-cases/handle-mux-webhook.use-case';

@ApiTags('Media Webhooks')
@Controller('media')
export class MediaWebhookController {
  constructor(private readonly handleWebhook: HandleMuxWebhookUseCase) {}

  @Post('mux-webhook')
  @ApiOperation({ summary: 'Mux video transcoding webhook' })
  @ApiExcludeEndpoint()
  async muxWebhook(
    @Req() req: Request,
    @Headers('mux-signature') signature: string,
  ): Promise<{ received: true }> {
    // express.raw (configured in main.ts for this path) leaves a Buffer on req.body.
    const rawBody = Buffer.isBuffer(req.body)
      ? (req.body as Buffer)
      : Buffer.from(JSON.stringify(req.body ?? {}));
    return this.handleWebhook.execute({ rawBody, signature: signature ?? '' });
  }
}
