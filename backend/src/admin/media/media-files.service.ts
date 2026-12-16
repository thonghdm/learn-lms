import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream, createWriteStream } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  stat,
  unlink,
} from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import {
  MediaStorageService,
  StorageFile,
} from '../../media-storage/media-storage.service';
import {
  StorageKeyContext,
  StorageKeyFactory,
} from '../../media-storage/storage-key.factory';
import { MAX_MEDIA_BYTES } from './media-file-policy';

const B2_REQUIRED_ENV_KEYS = [
  'B2_ENDPOINT',
  'B2_REGION',
  'B2_BUCKET_NAME',
  'B2_KEY_ID',
  'B2_APPLICATION_KEY',
] as const;

export interface StoredAssetFile {
  storageKey: string;
  storageDriver: string;
}
@Injectable()
export class MediaFilesService implements OnModuleInit {
  readonly localRoot: string;
  private readonly keyFactory: StorageKeyFactory;
  constructor(
    private readonly config: ConfigService,
    private readonly b2: MediaStorageService,
    @Optional() keyFactory?: StorageKeyFactory,
  ) {
    this.localRoot = resolve(
      config.get<string>('MEDIA_LOCAL_DIR') ||
        resolve(process.cwd(), 'uploads'),
    );
    this.keyFactory = keyFactory ?? new StorageKeyFactory(config);
  }
  onModuleInit() {
    void this.driver;
  }
  get driver(): 'local' | 'b2' {
    const configured = this.config
      .get<string>('MEDIA_STORAGE_DRIVER')
      ?.trim()
      .toLowerCase();
    const missingB2 = B2_REQUIRED_ENV_KEYS.filter(
      (key) => !this.config.get<string>(key)?.trim(),
    );
    if (configured === 'local') return 'local';
    if (configured === 'b2') {
      if (missingB2.length > 0) {
        throw new ServiceUnavailableException(
          `Media storage configuration missing: ${missingB2.join(', ')}`,
        );
      }
      return 'b2';
    }
    if (configured && configured !== 'auto') {
      throw new ServiceUnavailableException(
        `Unsupported MEDIA_STORAGE_DRIVER: ${configured}`,
      );
    }
    return missingB2.length === 0 ? 'b2' : 'local';
  }
  isReadableStorageKey(driver: string, key: string): boolean {
    if (driver === 'b2') return this.keyFactory.isReadableB2Key(key);
    if (driver === 'local') return this.keyFactory.isReadableLocalKey(key);
    return false;
  }
  isDeletableStorageKey(driver: string, key: string): boolean {
    if (driver === 'b2') return this.keyFactory.isDeletableB2Key(key);
    if (driver === 'local') return this.keyFactory.isDeletableLocalKey(key);
    return false;
  }
  isOwnedStorageKey(driver: string, key: string): boolean {
    return this.isDeletableStorageKey(driver, key);
  }
  private path(key: string) {
    if (!this.keyFactory.isReadableLocalKey(key))
      throw new BadRequestException('Invalid local storage key');
    return resolve(this.localRoot, key);
  }
  private async ensureSafeLocalDir(targetPath: string) {
    await mkdir(this.localRoot, { recursive: true });
    const dir = dirname(targetPath);
    await mkdir(dir, { recursive: true });
    const [rootReal, dirReal] = await Promise.all([
      realpath(this.localRoot),
      realpath(dir),
    ]);
    const inside = relative(rootReal, dirReal);
    if (inside.startsWith('..') || isAbsolute(inside))
      throw new BadRequestException('Invalid local storage path');
  }
  async localFile(key: string) {
    const path = this.path(key);
    try {
      if ((await lstat(path)).isSymbolicLink())
        throw new NotFoundException('File not found');
      const [root, target] = await Promise.all([
        realpath(this.localRoot),
        realpath(path),
      ]);
      const inside = relative(root, target);
      if (
        inside.startsWith('..') ||
        isAbsolute(inside) ||
        !(await stat(target)).isFile()
      )
        throw new NotFoundException('File not found');
      return target;
    } catch (error) {
      if (error.code === 'ENOENT')
        throw new NotFoundException('File not found');
      throw error;
    }
  }
  async upload(
    file: StorageFile,
    context?: StorageKeyContext,
  ): Promise<StoredAssetFile> {
    const effectiveContext = context ?? {
      purpose: this.keyFactory.resolveLibraryPurpose(file.mimetype),
    };
    if (this.driver === 'b2') {
      const key = this.keyFactory.buildKey(effectiveContext, file.originalname, {
        driver: 'b2',
      });
      return {
        storageDriver: 'b2',
        storageKey: (await this.b2.uploadFile(file, { key })).key,
      };
    }
    const storageKey = this.keyFactory.buildKey(
      effectiveContext,
      file.originalname,
      { driver: 'local' },
    );
    const targetPath = this.path(storageKey);
    await this.ensureSafeLocalDir(targetPath);
    let createdByUs = false;
    const handle = await open(targetPath, 'wx');
    createdByUs = true;
    try {
      await handle.writeFile(file.buffer);
    } catch (error) {
      await handle.close().catch(() => undefined);
      if (createdByUs) {
        await unlink(targetPath).catch(() => undefined);
      }
      throw error;
    }
    await handle.close();
    return { storageDriver: 'local', storageKey };
  }
  async copy(
    source: StoredAssetFile & { originalName: string; mimeType: string },
    context?: StorageKeyContext,
  ): Promise<StoredAssetFile> {
    const effectiveContext = context ?? {
      purpose: this.keyFactory.resolveLibraryPurpose(source.mimeType),
    };
    if (source.storageDriver === 'local') {
      const sourcePath = await this.localFile(source.storageKey);
      const storageKey = this.keyFactory.buildKey(
        effectiveContext,
        source.originalName,
        { driver: 'local' },
      );
      const targetPath = this.path(storageKey);
      await this.ensureSafeLocalDir(targetPath);
      let createdByUs = false;
      const handle = await open(targetPath, 'wx');
      createdByUs = true;
      try {
        await pipeline(
          createReadStream(sourcePath),
          createWriteStream(targetPath, { fd: handle.fd, autoClose: false }),
        );
      } catch (error) {
        if (createdByUs) {
          await handle.close().catch(() => undefined);
          await unlink(targetPath).catch(() => undefined);
        }
        throw error;
      }
      await handle.close();
      return { storageDriver: 'local', storageKey };
    }
    if (source.storageDriver !== 'b2')
      throw new BadRequestException('Unsupported storage driver');
    const targetKey = this.keyFactory.buildKey(
      effectiveContext,
      source.originalName,
      { driver: 'b2' },
    );
    const { url } = await this.b2.signGetObject(source.storageKey, 3600);
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (
      !response.ok ||
      !response.body ||
      Number(response.headers.get('content-length')) > MAX_MEDIA_BYTES
    )
      throw new ServiceUnavailableException('Cannot read source object');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_MEDIA_BYTES)
        throw new BadRequestException('Source object exceeds 25 MB');
      chunks.push(Buffer.from(chunk));
    }
    const result = await this.b2.uploadFile(
      {
        originalname: source.originalName,
        mimetype: source.mimeType,
        buffer: Buffer.concat(chunks),
      },
      { key: targetKey },
    );
    return { storageDriver: 'b2', storageKey: result.key };
  }
  async remove(file: StoredAssetFile) {
    if (!this.isDeletableStorageKey(file.storageDriver, file.storageKey))
      throw new BadRequestException('Unmanaged storage key');
    if (file.storageDriver === 'b2') return this.b2.deleteFile(file.storageKey);
    if (file.storageDriver !== 'local')
      throw new BadRequestException('Unsupported storage driver');
    try {
      await unlink(await this.localFile(file.storageKey));
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
  }
  async listLocalOwnedFiles(): Promise<
    { key: string; sizeBytes: number; updatedAt: string }[]
  > {
    try {
      const rootStat = await lstat(this.localRoot);
      if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) return [];
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return [];
      throw error;
    }
    const rootReal = await realpath(this.localRoot);
    const items: { key: string; sizeBytes: number; updatedAt: string }[] = [];
    const walk = async (dir: string) => {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = resolve(dir, entry.name);
        const rel = relative(rootReal, fullPath).replace(/\\/g, '/');
        if (rel === 'external-certificates' || rel.startsWith('external-certificates/')) {
          continue;
        }
        const info = await lstat(fullPath);
        if (info.isSymbolicLink()) continue;
        if (info.isDirectory()) {
          await walk(fullPath);
        } else if (info.isFile() && this.keyFactory.isReadableLocalKey(rel)) {
          items.push({
            key: rel,
            sizeBytes: info.size,
            updatedAt: info.mtime.toISOString(),
          });
        }
      }
    };
    await walk(rootReal);
    return items;
  }
  signedUrl(key: string, expiresInSeconds = 3600) {
    return this.b2.signGetObject(key, expiresInSeconds);
  }
  async readUtf8Text(file: StoredAssetFile, maxChars: number): Promise<string> {
    // Read at most four UTF-8 bytes per requested character, even for large objects.
    const maxBytes = Math.max(0, maxChars) * 4;
    if (!maxBytes) return '';
    let stream: AsyncIterable<Uint8Array>;
    let cancel: (() => void) | undefined;
    if (file.storageDriver === 'local') {
      const input = createReadStream(await this.localFile(file.storageKey), {
        start: 0,
        end: maxBytes - 1,
      });
      stream = input;
      cancel = () => input.destroy();
    } else if (file.storageDriver === 'b2') {
      const { url } = await this.signedUrl(file.storageKey);
      const response = await fetch(url, {
        signal: AbortSignal.timeout(30000),
        headers: { Range: `bytes=0-${maxBytes - 1}` },
      });
      if (!response.ok || !response.body)
        throw new ServiceUnavailableException('Cannot read source object');
      stream = response.body;
    } else throw new BadRequestException('Unsupported storage driver');
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '',
      bytes = 0;
    try {
      for await (const chunk of stream) {
        const bounded = chunk.subarray(0, maxBytes - bytes);
        bytes += bounded.length;
        text += decoder.decode(bounded, { stream: true });
        if (text.includes('\0')) return '';
        if (text.length >= maxChars || bytes >= maxBytes)
          return text.slice(0, maxChars);
      }
      text += decoder.decode();
      return text.includes('\0') ? '' : text.slice(0, maxChars);
    } catch (error) {
      if (error instanceof TypeError) return ''; // Invalid UTF-8: binary input.
      throw error;
    } finally {
      cancel?.();
    }
  }
}
