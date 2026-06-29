import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HandleMuxWebhookUseCase } from './handle-mux-webhook.use-case';
import { VideoAssetEntity } from '../../domain/entities/video-asset.entity';
import { VideoAssetStatus } from '../../domain/video-asset-status';

const COURSE_ID = 101n;
const INSTRUCTOR_ID = 900n;

function makeBody(event: Record<string, unknown>): Buffer {
  return Buffer.from(JSON.stringify(event), 'utf8');
}

describe('HandleMuxWebhookUseCase', () => {
  let useCase: HandleMuxWebhookUseCase;
  let videoAssets: any;
  let provider: { verifyWebhookSignature: jest.Mock };
  let outbox: { publish: jest.Mock };
  let prisma: any;
  let config: ConfigService;
  let ledgerCreate: jest.Mock;
  let txClient: any;

  const transcodingAsset = (): VideoAssetEntity => {
    const a = VideoAssetEntity.create({ instructorId: INSTRUCTOR_ID, courseId: COURSE_ID, lessonId: null });
    a.markTranscoding('mux_asset_1');
    return a;
  };
  const awaitingAsset = (): VideoAssetEntity =>
    VideoAssetEntity.create({ instructorId: INSTRUCTOR_ID, courseId: COURSE_ID, lessonId: null });

  beforeEach(() => {
    ledgerCreate = jest.fn().mockResolvedValue({}); // claim succeeds by default
    txClient = { projectionEventLedger: { create: ledgerCreate } };
    videoAssets = {
      findByUploadId: jest.fn(),
      findByAssetId: jest.fn(),
      save: jest.fn(async (a: VideoAssetEntity) => a),
      runInTransaction: jest.fn((work: any) => work(txClient)),
    };
    provider = { verifyWebhookSignature: jest.fn().mockReturnValue(true) };
    outbox = { publish: jest.fn().mockResolvedValue(undefined) };
    prisma = { $transaction: jest.fn((cb: any) => cb(txClient)) };
    config = { get: jest.fn().mockReturnValue('whsec') } as unknown as ConfigService;

    useCase = new HandleMuxWebhookUseCase(
      videoAssets,
      provider as any,
      outbox as any,
      prisma,
      config,
    );
  });

  it('throws BadRequestException on an invalid signature, before any DB work', async () => {
    provider.verifyWebhookSignature.mockReturnValue(false);

    await expect(
      useCase.execute({ rawBody: makeBody({ id: 'e1', type: 'video.asset.ready' }), signature: 'bad' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(videoAssets.save).not.toHaveBeenCalled();
  });

  it('video.upload.asset_created → finds by uploadId, marks TRANSCODING, saves', async () => {
    const asset = awaitingAsset();
    asset.assignUploadId('up_1');
    videoAssets.findByUploadId.mockResolvedValue(asset);

    const res = await useCase.execute({
      rawBody: makeBody({
        id: 'e_created',
        type: 'video.upload.asset_created',
        data: { upload_id: 'up_1', asset_id: 'mux_asset_7' },
      }),
      signature: 'ok',
    });

    expect(videoAssets.findByUploadId).toHaveBeenCalledWith('up_1');
    expect(videoAssets.save).toHaveBeenCalledTimes(1);
    expect(asset.status).toBe(VideoAssetStatus.TRANSCODING);
    expect(asset.assetId).toBe('mux_asset_7');
    expect(res).toEqual({ received: true });
  });

  it('video.asset.ready → marks READY, saves, publishes VideoAssetReadyEvent', async () => {
    const asset = transcodingAsset();
    videoAssets.findByAssetId.mockResolvedValue(asset);

    const res = await useCase.execute({
      rawBody: makeBody({
        id: 'e_ready',
        type: 'video.asset.ready',
        data: {
          id: 'mux_asset_1',
          duration: 123.6,
          playback_ids: [{ id: 'pb_signed', policy: 'signed' }],
        },
      }),
      signature: 'ok',
    });

    expect(videoAssets.findByAssetId).toHaveBeenCalledWith('mux_asset_1');
    expect(asset.status).toBe(VideoAssetStatus.READY);
    expect(asset.playbackId).toBe('pb_signed');
    expect(asset.durationSecs).toBe(124); // rounded
    expect(outbox.publish).toHaveBeenCalledTimes(1);
    expect(outbox.publish.mock.calls[0][1].eventName).toBe('media.video.ready');
    expect(res).toEqual({ received: true });
  });

  it('video.asset.errored → marks FAILED, publishes VideoAssetFailedEvent', async () => {
    const asset = transcodingAsset();
    videoAssets.findByAssetId.mockResolvedValue(asset);

    await useCase.execute({
      rawBody: makeBody({
        id: 'e_err',
        type: 'video.asset.errored',
        data: { id: 'mux_asset_1', errors: { messages: ['bad codec'] } },
      }),
      signature: 'ok',
    });

    expect(asset.status).toBe(VideoAssetStatus.FAILED);
    expect(asset.failureReason).toBe('bad codec');
    expect(outbox.publish).toHaveBeenCalledTimes(1);
    expect(outbox.publish.mock.calls[0][1].eventName).toBe('media.video.failed');
  });

  it('unknown event type → { received: true }, no asset mutation', async () => {
    const res = await useCase.execute({
      rawBody: makeBody({ id: 'e_x', type: 'video.asset.updated' }),
      signature: 'ok',
    });

    expect(res).toEqual({ received: true });
    expect(videoAssets.save).not.toHaveBeenCalled();
  });

  it('is idempotent: a duplicate Mux event id is skipped (save called once)', async () => {
    const asset = transcodingAsset();
    videoAssets.findByAssetId.mockResolvedValue(asset);
    // First delivery claims the ledger; second delivery's claim fails (duplicate).
    ledgerCreate
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('duplicate key'));

    const body = makeBody({
      id: 'dupe_evt',
      type: 'video.asset.ready',
      data: { id: 'mux_asset_1', playback_ids: [{ id: 'pb', policy: 'signed' }] },
    });

    await useCase.execute({ rawBody: body, signature: 'ok' });
    await useCase.execute({ rawBody: body, signature: 'ok' });

    expect(videoAssets.save).toHaveBeenCalledTimes(1);
  });
});
