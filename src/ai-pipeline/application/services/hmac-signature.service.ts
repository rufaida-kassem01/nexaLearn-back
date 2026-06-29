import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface PipelineSignatureResult {
  /** The full `X-Pipeline-Signature` header value: `t=<ts>,v1=<hex>` */
  header: string;
  /** Unix timestamp (seconds) used to produce the signature */
  timestamp: number;
}

/**
 * Shared-secret HMAC-SHA256 signer/verifier for service-to-service calls
 * between NexaLearn and the AI Pipeline.
 *
 * Header format (Stripe-style): `X-Pipeline-Signature: t=<unix_seconds>,v1=<hex_digest>`
 *
 * See docs/integration/AI_PIPELINE_INTEGRATION.md §4.
 */
@Injectable()
export class HmacSignatureService {
  private readonly logger = new Logger(HmacSignatureService.name);
  private readonly secret: string;
  private readonly replayWindowSeconds: number;

  constructor(config: ConfigService) {
    this.secret = config.getOrThrow<string>('PIPELINE_HMAC_SECRET');
    this.replayWindowSeconds = Number(
      config.get<string>('PIPELINE_HMAC_REPLAY_WINDOW') ?? '300',
    );
  }

  /**
   * Sign a raw body buffer for an outbound request to the pipeline.
   * Returns the formatted header string and the timestamp used.
   */
  sign(bodyRaw: Buffer): PipelineSignatureResult {
    const timestamp = Math.floor(Date.now() / 1000);
    const digest = this.computeDigest(timestamp, bodyRaw);
    return { header: `t=${timestamp},v1=${digest}`, timestamp };
  }

  /**
   * Verify an incoming `X-Pipeline-Signature` header against the raw body.
   * Checks both HMAC integrity and replay-window freshness.
   */
  verify(bodyRaw: Buffer, header: string): boolean {
    const parsed = this.parseHeader(header);
    if (!parsed) return false;

    const { timestamp, digest: providedDigest } = parsed;

    if (!this.isWithinReplayWindow(timestamp)) {
      this.logger.warn(
        `Replay window exceeded: timestamp=${timestamp}, now=${Math.floor(Date.now() / 1000)}, window=${this.replayWindowSeconds}s`,
      );
      return false;
    }

    const expectedDigest = this.computeDigest(timestamp, bodyRaw);

    const a = Buffer.from(expectedDigest);
    const b = Buffer.from(providedDigest);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private computeDigest(timestamp: number, bodyRaw: Buffer): string {
    const payload = `${timestamp}.${bodyRaw.toString('utf8')}`;
    return createHmac('sha256', this.secret)
      .update(payload)
      .digest('hex');
  }

  private isWithinReplayWindow(timestamp: number): boolean {
    const now = Math.floor(Date.now() / 1000);
    return Math.abs(now - timestamp) <= this.replayWindowSeconds;
  }

  private parseHeader(
    header: string,
  ): { timestamp: number; digest: string } | null {
    try {
      const parts = header.split(',').reduce<Record<string, string>>(
        (acc, kv) => {
          const idx = kv.indexOf('=');
          if (idx > 0) {
            acc[kv.slice(0, idx).trim()] = kv.slice(idx + 1).trim();
          }
          return acc;
        },
        {},
      );

      const ts = parts['t'];
      const digest = parts['v1'];
      if (!ts || !digest) return null;

      const timestamp = Number(ts);
      if (!Number.isInteger(timestamp) || timestamp <= 0) return null;

      if (!/^[a-f0-9]{64}$/.test(digest)) return null;

      return { timestamp, digest };
    } catch {
      return null;
    }
  }
}
