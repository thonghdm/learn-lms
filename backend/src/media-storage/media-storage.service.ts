import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  BadRequestException,
  Injectable,
  OnModuleDestroy,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { basename } from 'node:path';
import { StorageKeyContext, StorageKeyFactory } from './storage-key.factory';

export interface StorageFile {
  originalname: string;
  buffer: Buffer;
  mimetype: string;
}

export interface StoredMedia {
  key: string;
}

export interface SignedMediaUrl {
  url: string;
  expiresAt: string;
}

export interface ListedStorageObject {
  key: string;
  size?: number;
  lastModified?: string;
}

export interface ListedStoragePage {
  items: ListedStorageObject[];
  truncated: boolean;
  nextContinuationToken: string | null;
  pagesScanned: number;
}

const MAX_URL_TTL_SECONDS = 6 * 60 * 60;

@Injectable()
export class MediaStorageService implements OnModuleDestroy {
  private client?: S3Client;
  private bucket?: string;
  private readonly keyFactory: StorageKeyFactory;

  constructor(
    private readonly config: ConfigService,
    @Optional() keyFactory?: StorageKeyFactory,
  ) {
    this.keyFactory = keyFactory ?? new StorageKeyFactory(config);
  }

  private required(name: string): string {
    const value = this.config.get<string>(name)?.trim();
    if (!value) {
      throw new ServiceUnavailableException(
        `Media storage configuration missing: ${name}`,
      );
    }
    return value;
  }

  private storage(): { client: S3Client; bucket: string } {
    if (!this.client) {
      const endpoint = this.required('B2_ENDPOINT').replace(/\/$/, '');
      const region = this.required('B2_REGION');
      const bucket = this.required('B2_BUCKET_NAME');
      if (
        !/^[a-z0-9-]+$/.test(region) ||
        endpoint !== `https://s3.${region}.backblazeb2.com`
      ) {
        throw new ServiceUnavailableException(
          'B2_ENDPOINT must match B2_REGION',
        );
      }
      if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{4,61}[a-zA-Z0-9]$/.test(bucket)) {
        throw new ServiceUnavailableException('Invalid B2_BUCKET_NAME');
      }
      this.client = new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId: this.required('B2_KEY_ID'),
          secretAccessKey: this.required('B2_APPLICATION_KEY'),
        },
        forcePathStyle: true,
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      });
      this.bucket = bucket;
    }
    return { client: this.client, bucket: this.bucket! };
  }

  /** Accepts a buffered file (including a Multer memory-storage file). */
  async uploadFile(
    file: StorageFile,
    options?: { key?: string; context?: StorageKeyContext },
  ): Promise<StoredMedia> {
    if (
      !file ||
      !Buffer.isBuffer(file.buffer) ||
      file.buffer.length === 0 ||
      typeof file.originalname !== 'string' ||
      !file.originalname.trim() ||
      typeof file.mimetype !== 'string' ||
      !/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(file.mimetype)
    ) {
      throw new BadRequestException(
        'A non-empty buffered file and valid MIME type are required',
      );
    }
    let key: string;
    if (options?.key !== undefined) {
      if (!this.keyFactory.isWritableKey(options.key, 'b2')) {
        throw new BadRequestException('Invalid LMS media key');
      }
      key = options.key;
    } else {
      const context = options?.context ?? {
        purpose: this.keyFactory.resolveLibraryPurpose(file.mimetype),
      };
      key = this.keyFactory.buildKey(context, file.originalname, {
        driver: 'b2',
      });
    }
    const safeOriginalName =
      basename(file.originalname.replace(/\\/g, '/'))
        .replace(/[\x00-\x1f\x7f"<>]/g, '_')
        .slice(0, 240) || 'file';
    const { client, bucket } = this.storage();
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
          ContentDisposition: 'attachment',
          CacheControl: 'private, no-store',
          Metadata: {
            'original-name': encodeURIComponent(safeOriginalName),
          },
        }),
      );
      return { key };
    } catch {
      throw new ServiceUnavailableException('B2 media upload failed');
    }
  }

  /** Only accepts deletable keys in the active namespace, never arbitrary URLs or read-only historical prefixes. */
  async deleteFile(key: string): Promise<void> {
    if (typeof key !== 'string' || !this.keyFactory.isDeletableB2Key(key)) {
      throw new BadRequestException('Invalid LMS media key');
    }
    const { client, bucket } = this.storage();
    try {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    } catch {
      throw new ServiceUnavailableException('B2 media deletion failed');
    }
  }

  async signGetObject(
    key: string,
    expiresIn = MAX_URL_TTL_SECONDS,
  ): Promise<SignedMediaUrl> {
    if (typeof key !== 'string' || !this.keyFactory.isReadableB2Key(key)) {
      throw new BadRequestException('Invalid LMS media key');
    }
    if (
      !Number.isInteger(expiresIn) ||
      expiresIn < 1 ||
      expiresIn > MAX_URL_TTL_SECONDS
    ) {
      throw new BadRequestException(
        'URL lifetime must be between 1 and 21600 seconds',
      );
    }
    const { client, bucket } = this.storage();
    const issuedAt = new Date();
    try {
      const url = await getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
        { expiresIn, signingDate: issuedAt },
      );
      return {
        url,
        expiresAt: new Date(
          issuedAt.getTime() + expiresIn * 1000,
        ).toISOString(),
      };
    } catch {
      throw new ServiceUnavailableException('B2 media signing failed');
    }
  }

  async listObjectsPage(
    prefix: string,
    options?: {
      maxKeys?: number;
      maxPages?: number;
      continuationToken?: string;
    },
  ): Promise<ListedStoragePage> {
    if (!this.keyFactory.isOwnedB2Prefix(prefix)) {
      throw new BadRequestException('Invalid LMS media prefix');
    }
    const maxKeys = Math.min(1000, Math.max(1, options?.maxKeys ?? 1000));
    const maxPages = Math.min(50, Math.max(1, options?.maxPages ?? 5));
    const { client, bucket } = this.storage();
    const items: ListedStorageObject[] = [];
    let continuationToken = options?.continuationToken;
    let pagesScanned = 0;
    let truncated = false;
    try {
      do {
        const response = await client.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            MaxKeys: maxKeys,
            ContinuationToken: continuationToken,
          }),
        );
        pagesScanned++;
        for (const obj of response.Contents ?? []) {
          if (typeof obj.Key === 'string' && !obj.Key.endsWith('/')) {
            items.push({
              key: obj.Key,
              size: typeof obj.Size === 'number' ? obj.Size : undefined,
              lastModified: obj.LastModified?.toISOString(),
            });
          }
        }
        truncated = Boolean(response.IsTruncated);
        continuationToken = truncated
          ? response.NextContinuationToken
          : undefined;
      } while (continuationToken && pagesScanned < maxPages);
      return {
        items,
        truncated: Boolean(continuationToken),
        nextContinuationToken: continuationToken ?? null,
        pagesScanned,
      };
    } catch {
      throw new ServiceUnavailableException('B2 media listing failed');
    }
  }

  async listObjects(prefix: string): Promise<ListedStorageObject[]> {
    const page = await this.listObjectsPage(prefix, { maxPages: 50 });
    return page.items;
  }

  onModuleDestroy(): void {
    this.client?.destroy();
    this.client = undefined;
    this.bucket = undefined;
  }
}
