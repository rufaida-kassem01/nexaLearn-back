import { randomUUID } from 'node:crypto';
import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GenerationJobStatus } from '@prisma/client';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { PrismaService } from '../../../prisma/prisma.service';
import { tryBeginProjectionEvent } from '../../../projections/projection-ledger';
import {
  VIDEO_ASSET_REPOSITORY,
  VideoAssetRepository,
} from '../../domain/repositories/video-asset.repository';
import { VIDEO_PROVIDER, VideoProviderPort } from '../ports/video-provider.port';
import {
  VideoAssetFailedEvent,
  VideoAssetReadyEvent,
} from '../../domain/events/video-asset.events';
import { AiGenerationRequestedEvent } from '../../domain/events/ai-generation.events';
import { toOutboxEvent } from '../media-event.util';
import { Mp4RenditionStatus } from '../../domain/video-asset-status';

const MP4_BASE_URL = 'https://stream.mux.com';

const HANDLER_NAME = 'HandleMuxWebhookUseCase.process';

@Injectable()
export class HandleMuxWebhookUseCase {
  private readonly logger = new Logger(HandleMuxWebhookUseCase.name);

  constructor(
    @Inject(VIDEO_ASSET_REPOSITORY)
    private readonly videoAssets: VideoAssetRepository,
    @Inject(VIDEO_PROVIDER)
    private readonly provider: VideoProviderPort,
    private readonly outbox: OutboxPublisher,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async execute(input: { rawBody: Buffer; signature: string }): Promise<{ received: true }> {
    // 1) Verify the signature before trusting anything.
    const secret = this.config.get<string>('MUX_WEBHOOK_SECRET') ?? '';
    if (!this.provider.verifyWebhookSignature(input.rawBody, input.signature, secret)) {
      throw new BadRequestException('Invalid webhook signature.');
    }

    // 2) Parse.
    let event: MuxWebhookEvent;
    try {
      event = JSON.parse(input.rawBody.toString('utf8')) as MuxWebhookEvent;
    } catch {
      throw new BadRequestException('Invalid webhook payload.');
    }
    if (!event?.id || !event?.type) {
      throw new BadRequestException('Malformed webhook event.');
    }

    // Exactly-once across redeliveries, keyed on the Mux event id.
    const claimed = await this.prisma.$transaction((tx) =>
      tryBeginProjectionEvent({ tx, eventId: event.id, handlerName: HANDLER_NAME }),
    );
    if (!claimed) return { received: true };

    // 3) + 4) Route.
    switch (event.type) {
      case 'video.upload.asset_created':
        await this.onUploadAssetCreated(event);
        break;
      case 'video.asset.ready':
        await this.onAssetReady(event);
        break;
      case 'video.asset.mp4_rendition.ready':
        await this.onMp4RenditionReady(event);
        break;
      case 'video.asset.errored':
        await this.onAssetErrored(event);
        break;
      default:
        this.logger.debug(`Ignoring unhandled Mux event type: ${event.type}`);
    }

    return { received: true };
  }

  /** Upload bytes received; Mux created the asset → move to TRANSCODING. */
  private async onUploadAssetCreated(event: MuxWebhookEvent): Promise<void> {
    const uploadId = event.data?.upload_id ?? event.object?.id;
    const assetId = event.data?.asset_id ?? event.data?.id;
    if (!uploadId || !assetId) return;
    const asset = await this.videoAssets.findByUploadId(uploadId);
    if (!asset) {
      this.logger.warn(`No video asset for uploadId=${uploadId}`);
      return;
    }
    asset.markTranscoding(assetId);
    await this.videoAssets.save(asset);
  }

  /** Transcoding done → READY; enable MP4 rendition, create GenerationJob, publish events. */
  private async onAssetReady(event: MuxWebhookEvent): Promise<void> {
    const assetId = event.data?.id;
    if (!assetId) return;
    const asset = await this.videoAssets.findByAssetId(assetId);
    if (!asset) {
      this.logger.warn(`No video asset for assetId=${assetId}`);
      return;
    }
    const playbackId = this.firstPlaybackId(event);
    if (!playbackId) {
      this.logger.warn(`asset.ready without playback id, assetId=${assetId}`);
      return;
    }
    const durationSecs =
      typeof event.data?.duration === 'number' ? Math.round(event.data.duration) : null;

    asset.markReady(playbackId, durationSecs, null);

    // Enable MP4 static rendition (async; we log and continue on failure).
    const mp4Url = `${MP4_BASE_URL}/${playbackId}/high.mp4`;
    try {
      await this.provider.enableMp4Rendition(assetId);
      asset.assignMp4Rendition(mp4Url, Mp4RenditionStatus.PENDING);
    } catch {
      this.logger.warn(`MP4 rendition enable failed for asset ${assetId}; proceeding without it`);
    }

    await this.videoAssets.runInTransaction(async (tx) => {
      await this.videoAssets.save(asset, tx);

      // Publish VideoAssetReadyEvent (existing consumers).
      await this.outbox.publish(
        tx,
        toOutboxEvent(
          new VideoAssetReadyEvent({
            assetId: asset.id,
            lessonId: asset.lessonId?.toString() ?? null,
            courseId: asset.courseId.toString(),
            instructorId: asset.instructorId.toString(),
            durationSecs: asset.durationSecs,
            playbackId,
          }),
        ),
      );

      // If the asset is linked to a lesson, kick off AI generation.
      if (asset.lessonId != null && asset.mp4RenditionUrl) {
        const jobId = randomUUID();
        await tx.generationJob.create({
          data: {
            id: jobId,
            lessonId: asset.lessonId,
            videoAssetId: asset.id,
            status: GenerationJobStatus.QUEUED,
            attempt: 0,
          },
        });
        await this.outbox.publish(
          tx,
          toOutboxEvent(
            new AiGenerationRequestedEvent({
              jobId,
              lessonId: asset.lessonId.toString(),
              videoAssetId: asset.id,
              muxMp4Url: asset.mp4RenditionUrl,
              courseId: asset.courseId.toString(),
              instructorId: asset.instructorId.toString(),
            }),
          ),
        );
      }
    });
  }

  /** MP4 static rendition ready → update status to READY. */
  private async onMp4RenditionReady(event: MuxWebhookEvent): Promise<void> {
    const assetId = event.data?.id;
    if (!assetId) return;
    const asset = await this.videoAssets.findByAssetId(assetId);
    if (!asset) {
      this.logger.warn(`No video asset for assetId=${assetId}`);
      return;
    }
    asset.mp4RenditionStatus = Mp4RenditionStatus.READY;
    await this.videoAssets.save(asset);
    this.logger.log(`MP4 rendition ready for asset ${assetId}`);
  }

  /** Transcoding failed → FAILED; publish VideoAssetFailed. */
  private async onAssetErrored(event: MuxWebhookEvent): Promise<void> {
    const assetId = event.data?.id;
    if (!assetId) return;
    const asset = await this.videoAssets.findByAssetId(assetId);
    if (!asset) {
      this.logger.warn(`No video asset for assetId=${assetId}`);
      return;
    }
    const reason = event.data?.errors?.messages?.join('; ') ?? 'transcoding_failed';
    asset.markFailed(reason);
    await this.videoAssets.runInTransaction(async (tx) => {
      await this.videoAssets.save(asset, tx);
      await this.outbox.publish(
        tx,
        toOutboxEvent(
          new VideoAssetFailedEvent({
            assetId: asset.id,
            courseId: asset.courseId.toString(),
            instructorId: asset.instructorId.toString(),
            reason,
          }),
        ),
      );
    });
  }

  /** First signed playback id (falls back to first of any policy). */
  private firstPlaybackId(event: MuxWebhookEvent): string | null {
    const ids = event.data?.playback_ids ?? [];
    const signed = ids.find((p) => p.policy === 'signed');
    return (signed ?? ids[0])?.id ?? null;
  }
}

interface MuxWebhookEvent {
  id: string;
  type: string;
  object?: { id?: string };
  data?: {
    id?: string;
    upload_id?: string;
    asset_id?: string;
    duration?: number;
    playback_ids?: Array<{ id: string; policy: string }>;
    errors?: { messages?: string[] };
    static_renditions?: {
      status: string;
      files?: Array<{ name: string }>;
    };
  };
}
