import { VideoAssetEntity } from './video-asset.entity';
import { VideoAssetStatus } from '../video-asset-status';
import { VideoAssetInvalidStateTransitionException } from '../exceptions/media.exceptions';

const baseInput = {
  instructorId: 900n,
  courseId: 101n,
  lessonId: null as bigint | null,
};

/** Build an entity already advanced to a given status (transitions are guarded). */
function entityIn(status: VideoAssetStatus): VideoAssetEntity {
  const asset = VideoAssetEntity.create(baseInput);
  switch (status) {
    case VideoAssetStatus.AWAITING_UPLOAD:
      return asset;
    case VideoAssetStatus.UPLOADED:
      asset.markUploaded();
      return asset;
    case VideoAssetStatus.TRANSCODING:
      asset.markTranscoding('mux_asset_1');
      return asset;
    case VideoAssetStatus.READY:
      asset.markTranscoding('mux_asset_1');
      asset.markReady('pb_1', 120, 'https://img/t.jpg');
      return asset;
    case VideoAssetStatus.FAILED:
      asset.markFailed('boom');
      return asset;
  }
}

describe('VideoAssetEntity', () => {
  it('starts in AWAITING_UPLOAD after create()', () => {
    const asset = VideoAssetEntity.create(baseInput);
    expect(asset.status).toBe(VideoAssetStatus.AWAITING_UPLOAD);
    expect(asset.id).toEqual(expect.any(String));
    expect(asset.playbackId).toBeNull();
  });

  it('markUploaded() AWAITING_UPLOAD → UPLOADED', () => {
    const asset = entityIn(VideoAssetStatus.AWAITING_UPLOAD);
    asset.markUploaded();
    expect(asset.status).toBe(VideoAssetStatus.UPLOADED);
  });

  it('markUploaded() from TRANSCODING throws', () => {
    const asset = entityIn(VideoAssetStatus.TRANSCODING);
    expect(() => asset.markUploaded()).toThrow(VideoAssetInvalidStateTransitionException);
  });

  it('markTranscoding() AWAITING_UPLOAD → TRANSCODING, stores assetId', () => {
    const asset = entityIn(VideoAssetStatus.AWAITING_UPLOAD);
    asset.markTranscoding('mux_asset_42');
    expect(asset.status).toBe(VideoAssetStatus.TRANSCODING);
    expect(asset.assetId).toBe('mux_asset_42');
  });

  it('markTranscoding() UPLOADED → TRANSCODING, stores assetId', () => {
    const asset = entityIn(VideoAssetStatus.UPLOADED);
    asset.markTranscoding('mux_asset_43');
    expect(asset.status).toBe(VideoAssetStatus.TRANSCODING);
    expect(asset.assetId).toBe('mux_asset_43');
  });

  it('markReady() TRANSCODING → READY, sets all fields', () => {
    const asset = entityIn(VideoAssetStatus.TRANSCODING);
    asset.markReady('pb_99', 360, 'https://img/x.jpg');
    expect(asset.status).toBe(VideoAssetStatus.READY);
    expect(asset.playbackId).toBe('pb_99');
    expect(asset.durationSecs).toBe(360);
    expect(asset.thumbnailUrl).toBe('https://img/x.jpg');
  });

  it('markReady() from AWAITING_UPLOAD throws (cannot skip states)', () => {
    const asset = entityIn(VideoAssetStatus.AWAITING_UPLOAD);
    expect(() => asset.markReady('pb', 1, null)).toThrow(
      VideoAssetInvalidStateTransitionException,
    );
  });

  it('markFailed() from a non-READY state → FAILED, stores reason', () => {
    const asset = entityIn(VideoAssetStatus.TRANSCODING);
    asset.markFailed('encoding_error');
    expect(asset.status).toBe(VideoAssetStatus.FAILED);
    expect(asset.failureReason).toBe('encoding_error');
  });

  it('markFailed() from READY throws (cannot fail a ready asset)', () => {
    const asset = entityIn(VideoAssetStatus.READY);
    expect(() => asset.markFailed('nope')).toThrow(
      VideoAssetInvalidStateTransitionException,
    );
  });

  it('isReadyForPlayback() is true only when READY (with a playbackId)', () => {
    expect(entityIn(VideoAssetStatus.AWAITING_UPLOAD).isReadyForPlayback()).toBe(false);
    expect(entityIn(VideoAssetStatus.UPLOADED).isReadyForPlayback()).toBe(false);
    expect(entityIn(VideoAssetStatus.TRANSCODING).isReadyForPlayback()).toBe(false);
    expect(entityIn(VideoAssetStatus.FAILED).isReadyForPlayback()).toBe(false);
    expect(entityIn(VideoAssetStatus.READY).isReadyForPlayback()).toBe(true);
  });

  it('updates updatedAt on each transition', () => {
    const asset = VideoAssetEntity.create({ ...baseInput, now: new Date('2026-01-01T00:00:00Z') });
    const t0 = asset.updatedAt.getTime();

    asset.markUploaded(new Date('2026-01-01T01:00:00Z'));
    const t1 = asset.updatedAt.getTime();
    expect(t1).toBeGreaterThan(t0);

    asset.markTranscoding('a', new Date('2026-01-01T02:00:00Z'));
    const t2 = asset.updatedAt.getTime();
    expect(t2).toBeGreaterThan(t1);

    asset.markReady('pb', 1, null, new Date('2026-01-01T03:00:00Z'));
    expect(asset.updatedAt.getTime()).toBeGreaterThan(t2);
  });
});
