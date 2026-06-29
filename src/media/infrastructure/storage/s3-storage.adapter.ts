import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageProviderPort } from '../../application/ports/storage-provider.port';

/**
 * S3 storage adapter. @aws-sdk/client-s3 is lazily `require`d (puppeteer
 * precedent) so the app builds/boots without it; only PDF/thumbnail persistence
 * needs it at runtime. Run `npm install @aws-sdk/client-s3`. Returns the public
 * CloudFront URL for the stored key.
 */
@Injectable()
export class S3StorageAdapter extends StorageProviderPort {
  private readonly logger = new Logger(S3StorageAdapter.name);
  private client: unknown | null = null;

  constructor(private readonly config: ConfigService) {
    super();
  }

  private s3(): { client: any; PutObjectCommand: any } {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const sdk = require('@aws-sdk/client-s3');
    if (!this.client) {
      const region = this.config.get<string>('AWS_REGION');
      const accessKeyId = this.config.get<string>('AWS_ACCESS_KEY_ID');
      const secretAccessKey = this.config.get<string>('AWS_SECRET_ACCESS_KEY');
      this.client = new sdk.S3Client({
        region,
        // Omit explicit creds to fall back to the default provider chain
        // (instance role / IRSA) when keys are absent.
        ...(accessKeyId && secretAccessKey
          ? { credentials: { accessKeyId, secretAccessKey } }
          : {}),
      });
    }
    return { client: this.client, PutObjectCommand: sdk.PutObjectCommand };
  }

  async uploadFile(key: string, buffer: Buffer, contentType: string): Promise<string> {
    const bucket = this.config.get<string>('AWS_S3_BUCKET');
    const cdn = this.config.get<string>('AWS_CLOUDFRONT_DOMAIN');
    try {
      const { client, PutObjectCommand } = this.s3();
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: buffer,
          ContentType: contentType,
        }),
      );
      return `https://${cdn}/${key}`;
    } catch (error) {
      this.logger.error(`S3 uploadFile failed for key=${key}`, error as Error);
      throw new ServiceUnavailableException('File storage is unavailable.');
    }
  }
}
