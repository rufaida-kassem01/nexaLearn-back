export enum VideoAssetStatus {
  AWAITING_UPLOAD = 'AWAITING_UPLOAD',
  UPLOADED = 'UPLOADED',
  TRANSCODING = 'TRANSCODING',
  READY = 'READY',
  FAILED = 'FAILED',
}

export enum VideoProvider {
  mux = 'mux',
  cloudflare = 'cloudflare',
}

export enum Mp4RenditionStatus {
  PENDING = 'PENDING',
  READY = 'READY',
  FAILED = 'FAILED',
}
