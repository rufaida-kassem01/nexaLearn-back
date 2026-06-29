import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  VIDEO_ASSET_REPOSITORY,
  VideoAssetRepository,
} from '../../domain/repositories/video-asset.repository';

const DEFAULT_INTERVAL_MS = 1_800_000; // 30 min
const DEFAULT_TIMEOUT_HOURS = 2;

/**
 * Fails video assets stuck in AWAITING_UPLOAD past the timeout (abandoned upload
 * URLs). Follows the project's setInterval-in-onModuleInit job precedent
 * (OutboxDispatcher / PaymentExpiration) — no @nestjs/schedule dependency.
 */
@Injectable()
export class VideoAssetTimeoutJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VideoAssetTimeoutJob.name);
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(VIDEO_ASSET_REPOSITORY)
    private readonly videoAssetRepository: VideoAssetRepository,
  ) {}

  onModuleInit(): void {
    const intervalMs = Number(
      process.env.VIDEO_UPLOAD_TIMEOUT_CHECK_INTERVAL_MS ?? String(DEFAULT_INTERVAL_MS),
    );
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    try {
      const timeoutHours = Number(
        process.env.VIDEO_UPLOAD_TIMEOUT_HOURS ?? String(DEFAULT_TIMEOUT_HOURS),
      );
      const olderThan = new Date(Date.now() - timeoutHours * 3600 * 1000);
      const timedOut = await this.videoAssetRepository.findTimedOutAwaitingUpload(olderThan);
      for (const asset of timedOut) {
        try {
          asset.markFailed('upload_timeout');
          await this.videoAssetRepository.save(asset);
          this.logger.warn(`video_asset_upload_timeout assetId=${asset.id}`);
        } catch (err) {
          // A concurrent webhook may have advanced the asset; skip and continue.
          this.logger.debug(`skip timeout for assetId=${asset.id}: ${String(err)}`);
        }
      }
    } catch (err) {
      this.logger.error('VideoAssetTimeoutJob tick failed', err as Error);
    }
  }
}
