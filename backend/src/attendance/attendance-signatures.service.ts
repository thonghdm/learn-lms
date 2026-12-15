import {
  BadRequestException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { createReadStream } from 'node:fs';
import {
  MediaFilesService,
  StoredAssetFile,
} from '../admin/media/media-files.service';
import type { StorageFile } from '../media-storage/media-storage.service';

export const MAX_SIGNATURE_BYTES = 512 * 1024;
@Injectable()
export class AttendanceSignaturesService {
  constructor(private readonly files: MediaFilesService) {}
  validate(file?: StorageFile) {
    if (
      !file ||
      file.buffer.length > MAX_SIGNATURE_BYTES ||
      file.buffer.length < 33 ||
      !file.buffer
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      file.buffer.toString('ascii', 12, 16) !== 'IHDR'
    )
      throw new BadRequestException(
        'A valid PNG signature up to 512 KB is required',
      );
    return { ...file, originalname: 'signature.png', mimetype: 'image/png' };
  }
  upload(file: StorageFile | undefined, sessionId: string) {
    return this.files.upload(this.validate(file), {
      purpose: 'ATTENDANCE_SIGNATURE',
      workspaceId: 'default-academic',
      sessionId,
    });
  }
  remove(file: StoredAssetFile) {
    return this.files.remove(file);
  }
  async stream(driver: string | null, key: string | null) {
    if (!driver || !key) throw new NotFoundException('Signature not found');
    if (driver === 'local')
      return new StreamableFile(
        createReadStream(await this.files.localFile(key)),
        { type: 'image/png', disposition: 'inline; filename="signature.png"' },
      );
    const { url } = await this.files.signedUrl(key);
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new NotFoundException('Signature not found');
    return new StreamableFile(Buffer.from(await response.arrayBuffer()), {
      type: 'image/png',
      disposition: 'inline; filename="signature.png"',
    });
  }
}
