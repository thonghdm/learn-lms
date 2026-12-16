import {
  BadRequestException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { crc32, inflateSync } from 'node:zlib';
import {
  MediaFilesService,
  StoredAssetFile,
} from '../admin/media/media-files.service';
import type { StorageFile } from '../media-storage/media-storage.service';

export const MAX_SIGNATURE_BYTES = 512 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const VALID_PNG_BIT_DEPTHS = new Set([1, 2, 4, 8, 16]);
const VALID_PNG_COLOR_TYPES = new Set([0, 2, 3, 4, 6]);
const MAX_SIGNATURE_DIMENSION = 4096;
const MAX_DECOMPRESSED_SIGNATURE_BYTES = 16 * 1024 * 1024;

function isValidPngBuffer(buffer: Buffer): boolean {
  if (
    buffer.length < 33 ||
    buffer.length > MAX_SIGNATURE_BYTES ||
    !buffer.subarray(0, 8).equals(PNG_SIGNATURE)
  ) {
    return false;
  }
  let offset = 8;
  let sawIhdr = false;
  let sawIend = false;
  const idatChunks: Buffer[] = [];
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    if (length > buffer.length - offset - 12) return false;
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) return false;
    const crcOffset = offset + 8 + length;
    const actualCrc = buffer.readUInt32BE(crcOffset);
    const expectedCrc = crc32(buffer.subarray(offset + 4, crcOffset)) >>> 0;
    if (type !== 'IDAT' && actualCrc !== expectedCrc) return false;
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (!sawIhdr) {
      if (type !== 'IHDR' || length !== 13) return false;
      const width = buffer.readUInt32BE(dataStart);
      const height = buffer.readUInt32BE(dataStart + 4);
      const bitDepth = buffer[dataStart + 8];
      const colorType = buffer[dataStart + 9];
      const compression = buffer[dataStart + 10];
      const filter = buffer[dataStart + 11];
      const interlace = buffer[dataStart + 12];
      if (
        width < 1 ||
        width > MAX_SIGNATURE_DIMENSION ||
        height < 1 ||
        height > MAX_SIGNATURE_DIMENSION ||
        !VALID_PNG_BIT_DEPTHS.has(bitDepth) ||
        !VALID_PNG_COLOR_TYPES.has(colorType) ||
        compression !== 0 ||
        filter !== 0 ||
        (interlace !== 0 && interlace !== 1)
      ) {
        return false;
      }
      sawIhdr = true;
    } else if (type === 'IHDR') {
      return false;
    } else if (type === 'IDAT') {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      if (length !== 0 || crcOffset + 4 !== buffer.length) return false;
      sawIend = true;
      offset = crcOffset + 4;
      break;
    }
    offset = crcOffset + 4;
  }
  if (
    !sawIhdr ||
    !sawIend ||
    idatChunks.length === 0 ||
    offset !== buffer.length
  ) {
    return false;
  }
  try {
    inflateSync(Buffer.concat(idatChunks), {
      maxOutputLength: MAX_DECOMPRESSED_SIGNATURE_BYTES,
    });
    return true;
  } catch {
    return false;
  }
}

@Injectable()
export class AttendanceSignaturesService {
  constructor(private readonly files: MediaFilesService) {}
  validate(file?: StorageFile) {
    if (!file || !isValidPngBuffer(file.buffer))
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
