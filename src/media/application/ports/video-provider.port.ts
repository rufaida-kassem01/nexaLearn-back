export const VIDEO_PROVIDER = Symbol('VIDEO_PROVIDER');

export interface DirectUpload {
  uploadId: string;
  uploadUrl: string;
}

export interface ProviderAsset {
  assetId: string;
  status: string;
  playbackIds: string[];
}

/**
 * Provider-neutral video operations (Mux today, Cloudflare swappable). No Mux
 * types leak past this boundary.
 */
export abstract class VideoProviderPort {
  abstract createDirectUpload(input: {
    corsOrigin: string;
    timeoutSeconds: number;
  }): Promise<DirectUpload>;

  abstract getAsset(uploadId: string): Promise<ProviderAsset | null>;

  /** Stateless signed playback JWT (RS256). Not persisted. */
  abstract createSignedPlaybackToken(playbackId: string, ttlSeconds: number): string;

  abstract verifyWebhookSignature(
    payload: Buffer,
    signature: string,
    secret: string,
  ): boolean;

  /** Enable MP4 static-rendition for an asset (async preparation begins). */
  abstract enableMp4Rendition(assetId: string): Promise<void>;
}
