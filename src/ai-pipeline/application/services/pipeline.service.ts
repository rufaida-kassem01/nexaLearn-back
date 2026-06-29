import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HmacSignatureService } from './hmac-signature.service';

export interface PipelineResponse {
  ok: boolean;
  status: number;
  body: unknown;
}

@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(
    private readonly hmac: HmacSignatureService,
    config: ConfigService,
  ) {
    this.baseUrl = config.getOrThrow<string>('PIPELINE_BASE_URL');
    this.timeoutMs = Number(config.get<string>('PIPELINE_TIMEOUT_MS') ?? '10000');
  }

  async post(path: string, payload: Record<string, unknown>): Promise<PipelineResponse> {
    const url = `${this.baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
    const bodyRaw = Buffer.from(JSON.stringify(payload));
    const { header } = this.hmac.sign(bodyRaw);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Pipeline-Signature': header,
        },
        body: bodyRaw,
        signal: controller.signal,
      });

      const body = await res.json().catch(() => null);

      if (!res.ok) {
        this.logger.warn(
          `Pipeline POST ${path} failed: ${res.status} ${JSON.stringify(body)}`,
        );
      }

      return { ok: res.ok, status: res.status, body };
    } catch (err) {
      this.logger.error(`Pipeline POST ${path} error: ${err}`);
      return { ok: false, status: 0, body: { error: String(err) } };
    } finally {
      clearTimeout(timeout);
    }
  }
}
