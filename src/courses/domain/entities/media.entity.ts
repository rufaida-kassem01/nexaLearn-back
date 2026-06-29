export interface MediaProps {
  id: bigint;
  lessonId: bigint;
  fileName: string;
  fileUrl: string;
  fileType: string;
  fileSizeBytes: bigint;
  createdAt: Date;
}

export class MediaEntity {
  readonly id: bigint;
  readonly lessonId: bigint;
  readonly fileName: string;
  readonly fileUrl: string;
  readonly fileType: string;
  readonly fileSizeBytes: bigint;
  readonly createdAt: Date;

  constructor(props: MediaProps) {
    this.id = props.id;
    this.lessonId = props.lessonId;
    this.fileName = props.fileName;
    this.fileUrl = props.fileUrl;
    this.fileType = props.fileType;
    this.fileSizeBytes = props.fileSizeBytes;
    this.createdAt = props.createdAt;
  }

  isVideo(): boolean {
    return this.fileType.startsWith('video/');
  }

  fileSizeMB(): number {
    return Number(this.fileSizeBytes) / (1024 * 1024);
  }
}
