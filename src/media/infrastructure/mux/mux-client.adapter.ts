import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  DirectUpload,
  ProviderAsset,
  VideoProviderPort,
} from '../../application/ports/video-provider.port';

/**
 * Mux adapter. @mux/mux-node and jsonwebtoken are lazily `require`d (matching the
 * puppeteer precedent) so the app builds/boots without them installed; only the
 * media routes need them at runtime. Run `npm install @mux/mux-node jsonwebtoken`.
 * Internal Mux/JWT errors are logged and never surfaced to callers verbatim.
 */
@Injectable()
export class MuxClientAdapter extends VideoProviderPort {
  private readonly logger = new Logger(MuxClientAdapter.name);
  private muxClient: unknown | null = null;

  constructor(private readonly config: ConfigService) {
    super();
  }

  private mux(): any {
    if (this.muxClient) return this.muxClient;
    const tokenId = this.config.get<string>('MUX_TOKEN_ID');
    const tokenSecret = this.config.get<string>('MUX_TOKEN_SECRET');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Mux = require('@mux/mux-node');
    const MuxCtor = Mux.default ?? Mux;
    this.muxClient = new MuxCtor({ tokenId, tokenSecret });
    return this.muxClient;
  }

  async createDirectUpload(input: {
    corsOrigin: string;
    timeoutSeconds: number;
  }): Promise<DirectUpload> {
    try {
      const upload = await this.mux().video.uploads.create({
        cors_origin: input.corsOrigin,
        new_asset_settings: { playback_policy: ['signed'] },
        timeout: input.timeoutSeconds,
      });
      return { uploadId: upload.id, uploadUrl: upload.url };
    } catch (error) {
      this.logger.error('Mux createDirectUpload failed', error as Error);
      throw new ServiceUnavailableException('Video provider is unavailable.');
    }
  }

  async getAsset(uploadId: string): Promise<ProviderAsset | null> {
    try {
      const upload = await this.mux().video.uploads.retrieve(uploadId);
      if (!upload?.asset_id) return null;
      const asset = await this.mux().video.assets.retrieve(upload.asset_id);
      return {
        assetId: asset.id,
        status: asset.status,
        playbackIds: (asset.playback_ids ?? []).map(
          (p: { id: string }) => p.id,
        ),
      };
    } catch (error) {
      this.logger.error('Mux getAsset failed', error as Error);
      return null;
    }
  }

  createSignedPlaybackToken(playbackId: string, ttlSeconds: number): string {
    try {
      const keyId = this.config.get<string>('MUX_SIGNING_KEY_ID');
      const privateKey = this.resolvePrivateKey();
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const jwt = require('jsonwebtoken');
      return jwt.sign(
        {
          sub: playbackId,
          aud: 'v',
          exp: Math.floor(Date.now() / 1000) + ttlSeconds,
          kid: keyId,
        },
        privateKey,
        { algorithm: 'RS256', keyid: keyId },
      );
    } catch (error) {
      this.logger.error('Mux signed token generation failed', error as Error);
      throw new ServiceUnavailableException('Could not sign playback token.');
    }
  }

  async enableMp4Rendition(assetId: string): Promise<void> {
    try {
      await this.mux().video.assets.update(assetId, {
        mp4_support: 'standard',
      });
      this.logger.log(`MP4 rendition enabled for asset ${assetId}`);
    } catch (error) {
      this.logger.error(
        `Failed to enable MP4 rendition for asset ${assetId}`,
        error as Error,
      );
    }
  }

  verifyWebhookSignature(
    payload: Buffer,
    signature: string,
    secret: string,
  ): boolean {
    try {
      if (!signature || !secret) return false;
      // Mux header format: "t=<ts>,v1=<sig>". Fall back to a raw hex signature.
      const parts = signature
        .split(',')
        .reduce<Record<string, string>>((acc, kv) => {
          const [k, v] = kv.split('=');
          if (k && v) acc[k.trim()] = v.trim();
          return acc;
        }, {});
      const provided = parts.v1 ?? signature;
      const signedPayload = parts.t
        ? `${parts.t}.${payload.toString('utf8')}`
        : payload;
      const expected = createHmac('sha256', secret)
        .update(signedPayload)
        .digest('hex');
      const a = Buffer.from(expected);
      const b = Buffer.from(provided);
      return a.length === b.length && timingSafeEqual(a, b);
    } catch (error) {
      this.logger.error(
        'Mux webhook signature verification failed',
        error as Error,
      );
      return false;
    }
  }

  /** Accepts a raw PEM or a base64-encoded PEM in MUX_SIGNING_PRIVATE_KEY. */
  private resolvePrivateKey(): string {
    const raw = this.config.get<string>('MUX_SIGNING_PRIVATE_KEY') ?? '';
    if (raw.includes('BEGIN')) return raw;
    return Buffer.from(raw, 'base64').toString('utf8');
  }
}
