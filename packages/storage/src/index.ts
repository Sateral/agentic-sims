import { AwsClient } from "aws4fetch";

export interface StorageConfig {
  /** Address of the S3 API, such as https://<account>.r2.cloudflarestorage.com */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** Lets someone without the key upload one video, until it expires: PUT the file to `url` with exactly these headers. */
export interface UploadLink {
  url: string;
  headers: Record<string, string>;
}

/**
 * Videos in a private Cloudflare R2 bucket. It never retries or lists by itself, and whoever calls it counts the
 * operation first (`packages/services/src/storage.ts`), as R2 has no spending cap.
 */
export class Storage {
  private readonly client: AwsClient;

  constructor(private readonly config: StorageConfig) {
    // aws4fetch retries server errors by itself unless told not to.
    this.client = new AwsClient({ ...config, service: "s3", region: "auto", retries: 0 });
  }

  /** A link to upload exactly `bytes` bytes, in the storage class that has a free allowance. */
  async uploadLink(key: string, bytes: number, seconds: number): Promise<UploadLink> {
    const headers = { "content-type": "video/mp4", "x-amz-storage-class": "STANDARD" };
    const url = await this.sign("PUT", key, seconds, { ...headers, "content-length": String(bytes) });
    return { url, headers };
  }

  /** A link that plays the video, and can be used until it expires. */
  viewLink(key: string, seconds: number): Promise<string> {
    return this.sign("GET", key, seconds);
  }

  async download(key: string): Promise<Uint8Array<ArrayBuffer>> {
    const res = await this.client.fetch(this.address(key), { signal: AbortSignal.timeout(45_000) });
    if (!res.ok) throw new Error(`Could not read the video from storage (HTTP ${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }

  /** Free of charge. Succeeds when the file is already gone. */
  async remove(key: string): Promise<void> {
    const res = await this.client.fetch(this.address(key), { method: "DELETE", signal: AbortSignal.timeout(15_000) });
    if (!res.ok && res.status !== 404) throw new Error(`Could not delete the video from storage (HTTP ${res.status})`);
  }

  private address(key: string): string {
    return `${this.config.endpoint}/${this.config.bucket}/${key}`;
  }

  private async sign(method: string, key: string, seconds: number, headers?: Record<string, string>): Promise<string> {
    const signed = await this.client.sign(`${this.address(key)}?X-Amz-Expires=${seconds}`, { method, headers, aws: { signQuery: true, allHeaders: true } });
    return signed.url;
  }
}
