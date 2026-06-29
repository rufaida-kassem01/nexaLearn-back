export const STORAGE_PROVIDER = Symbol('STORAGE_PROVIDER');

/**
 * Object storage abstraction (S3 today). Returns the public URL of the stored
 * object. Provider-neutral — no AWS SDK types leak past this boundary.
 */
export abstract class StorageProviderPort {
  abstract uploadFile(
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<string>;
}
