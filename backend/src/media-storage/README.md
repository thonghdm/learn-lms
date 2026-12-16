# Backblaze B2 storage

Reusable base only: no HTTP routes or feature integrations. Configuration is read lazily from the five `B2_*` variables in `backend/.env` (see `.env.example`). Missing/invalid configuration fails when a function is called, without preventing app startup.

Import `MediaStorageModule` in the consuming Nest module and inject `MediaStorageService`:

```ts
@Module({ imports: [MediaStorageModule], providers: [YourService] })
export class YourModule {}

@Injectable()
export class YourService {
  constructor(private readonly storage: MediaStorageService) {}

  async example(buffer: Buffer) {
    const { key } = await this.storage.uploadFile({
      originalname: 'example.pdf',
      buffer,
      mimetype: 'application/pdf',
    });
    // Persist key, not the temporary URL.
    const { url, expiresAt } = await this.storage.signGetObject(key, 3600);
    return { key, url, expiresAt };
  }
}
```

- `uploadFile(file: StorageFile, options?: { key?: string; context?: StorageKeyContext }): Promise<StoredMedia>` accepts a non-empty Buffer; Multer memory-storage files are structurally compatible. Generates structured keys via `StorageKeyFactory` (`{STORAGE_APP_PREFIX}/{STORAGE_ENV}/...`, e.g. `lms/development/library/images/<uuid>[.ext]`), stores `Metadata['original-name']`, and avoids bucket-root collisions.
- `signGetObject(key, expiresIn = 21600)` creates a signed GET URL for private or public buckets (accepts both structured keys for the active environment and legacy `lets-learn/YYYY-MM-DD/<uuid>[.ext]` keys). Lifetime: 1–21600 seconds. Signing does not verify object existence or bucket permissions. Treat signed URLs as temporary bearer credentials.
- `deleteFile(key)` deletes an LMS-managed key. Does not accept arbitrary URLs, foreign prefixes, or `certificates/external/` keys. Bucket versioning may retain older versions/delete markers.
- `listObjects(prefix)` lists objects strictly within application-owned namespaces (`{STORAGE_APP_PREFIX}/{STORAGE_ENV}/` and `lets-learn/`).

Consumers must enforce authentication, workspace/object ownership, file size limits and MIME/content validation before calling these functions. This base does not make the bucket public or change its CORS, permissions or lifecycle. Buffered upload is intended for files that fit in application memory; large video uploads need a separate multipart/streaming integration. Objects are served as attachments by default.

SDK configuration follows the reference project's `media-storage` module: path style and checksums `WHEN_REQUIRED`.
References: [Backblaze JavaScript v3 setup](https://www.backblaze.com/docs/cloud-storage-use-the-aws-sdk-for-javascript-v3-with-backblaze-b2), [AWS checksum settings](https://docs.aws.amazon.com/sdkref/latest/guide/feature-dataintegrity.html).

Verification: run `pnpm --filter lets-learn build` from the repository root, then `node --test test/media-storage.test.cjs` and `node --test test/storage-routing-med19.test.cjs` from `backend/`. Tests use the real SDK signer and mock outbound upload/delete/list requests, so they do not modify the bucket. This native Node test avoids the Jest 30/NestJS ESM limitation on Node 22; the project runtime requirement remains Node 24.
