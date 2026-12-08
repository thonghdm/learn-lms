import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { createReadStream } from 'node:fs';
import {
  copyFile,
  lstat,
  mkdir,
  realpath,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import {
  MediaStorageService,
  StorageFile,
} from '../../media-storage/media-storage.service';
import { MAX_MEDIA_BYTES } from './media-file-policy';

export interface StoredAssetFile {
  storageKey: string;
  storageDriver: string;
}
@Injectable()
export class MediaFilesService {
  readonly localRoot: string;
  constructor(
    private readonly config: ConfigService,
    private readonly b2: MediaStorageService,
  ) {
    this.localRoot = resolve(
      config.get<string>('MEDIA_LOCAL_DIR') ||
        resolve(process.cwd(), 'uploads'),
    );
  }
  get driver(): 'local' | 'b2' {
    return this.config.get('MEDIA_STORAGE_DRIVER') !== 'local' &&
      [
        'B2_ENDPOINT',
        'B2_REGION',
        'B2_BUCKET_NAME',
        'B2_KEY_ID',
        'B2_APPLICATION_KEY',
      ].every((key) => this.config.get<string>(key)?.trim())
      ? 'b2'
      : 'local';
  }
  private key(name: string) {
    const extension = extname(name).toLowerCase();
    return `${randomUUID()}${/^\.[a-z0-9]{1,10}$/.test(extension) ? extension : ''}`;
  }
  private path(key: string) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?:\.[a-z0-9]{1,10})?$/.test(
        key,
      )
    )
      throw new BadRequestException('Invalid local storage key');
    return resolve(this.localRoot, key);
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
  async upload(file: StorageFile): Promise<StoredAssetFile> {
    if (this.driver === 'b2')
      return {
        storageDriver: 'b2',
        storageKey: (await this.b2.uploadFile(file)).key,
      };
    await mkdir(this.localRoot, { recursive: true });
    const storageKey = this.key(file.originalname);
    await writeFile(this.path(storageKey), file.buffer, { flag: 'wx' });
    return { storageDriver: 'local', storageKey };
  }
  async copy(
    source: StoredAssetFile & { originalName: string; mimeType: string },
  ): Promise<StoredAssetFile> {
    if (source.storageDriver === 'local') {
      const sourcePath = await this.localFile(source.storageKey),
        storageKey = this.key(source.originalName);
      await copyFile(
        sourcePath,
        this.path(storageKey),
        constants.COPYFILE_EXCL,
      );
      return { storageDriver: 'local', storageKey };
    }
    if (source.storageDriver !== 'b2')
      throw new BadRequestException('Unsupported storage driver');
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
    // Copy via the existing B2 abstraction; credentials and S3 configuration live there only.
    const result = await this.b2.uploadFile({
      originalname: source.originalName,
      mimetype: source.mimeType,
      buffer: Buffer.concat(chunks),
    });
    return { storageDriver: 'b2', storageKey: result.key };
  }
  async remove(file: StoredAssetFile) {
    if (file.storageDriver === 'b2') return this.b2.deleteFile(file.storageKey);
    if (file.storageDriver !== 'local')
      throw new BadRequestException('Unsupported storage driver');
    try {
      await unlink(await this.localFile(file.storageKey));
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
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
