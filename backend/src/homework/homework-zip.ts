import { BadRequestException } from '@nestjs/common';
import { safeFilename } from '../admin/media/media-file-policy';

export type HomeworkZipFile = {
  originalName: string;
  size: number;
};

const utf8 = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit++)
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});

function crc32Update(crc: number, bytes: Uint8Array) {
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return crc >>> 0;
}

function localHeader(name: Buffer) {
  const header = Buffer.alloc(30 + name.length);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x0808, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(0x21, 12);
  header.writeUInt16LE(name.length, 26);
  header.writeUInt16LE(0, 28);
  name.copy(header, 30);
  return header;
}

function dataDescriptor(crc: number, size: number) {
  const descriptor = Buffer.alloc(16);
  descriptor.writeUInt32LE(0x08074b50, 0);
  descriptor.writeUInt32LE(crc, 4);
  descriptor.writeUInt32LE(size, 8);
  descriptor.writeUInt32LE(size, 12);
  return descriptor;
}

function centralHeader(
  name: Buffer,
  crc: number,
  size: number,
  offset: number,
) {
  const header = Buffer.alloc(46 + name.length);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(20, 6);
  header.writeUInt16LE(0x0808, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(0, 12);
  header.writeUInt16LE(0x21, 14);
  header.writeUInt32LE(crc, 16);
  header.writeUInt32LE(size, 20);
  header.writeUInt32LE(size, 24);
  header.writeUInt16LE(name.length, 28);
  header.writeUInt32LE(0, 38);
  header.writeUInt32LE(offset, 42);
  name.copy(header, 46);
  return header;
}

function endRecord(
  count: number,
  directorySize: number,
  directoryOffset: number,
) {
  const record = Buffer.alloc(22);
  record.writeUInt32LE(0x06054b50, 0);
  record.writeUInt16LE(count, 8);
  record.writeUInt16LE(count, 10);
  record.writeUInt32LE(directorySize, 12);
  record.writeUInt32LE(directoryOffset, 16);
  return record;
}

function uniqueNames(files: HomeworkZipFile[]) {
  const used = new Set<string>();
  return files.map((file) => {
    const clean = safeFilename(file.originalName);
    const extensionIndex = clean.lastIndexOf('.');
    const stem = extensionIndex > 0 ? clean.slice(0, extensionIndex) : clean;
    const extension = extensionIndex > 0 ? clean.slice(extensionIndex) : '';
    let name = clean;
    let suffix = 2;
    while (used.has(name.toLocaleLowerCase())) {
      name = `${stem} (${suffix})${extension}`;
      suffix++;
    }
    used.add(name.toLocaleLowerCase());
    return name;
  });
}

export async function* createHomeworkZip<T extends HomeworkZipFile>(
  files: T[],
  openFile: (file: T) => AsyncIterable<Uint8Array>,
): AsyncGenerator<Buffer> {
  if (files.length > 65535)
    throw new BadRequestException(
      'Too many files for a single homework archive',
    );
  const names = uniqueNames(files).map((name) =>
    Buffer.from(utf8.encode(name)),
  );
  const expectedArchiveSize = files.reduce(
    (total, file, index) =>
      total + file.size + 30 + 16 + 46 + names[index].length * 2,
    22,
  );
  if (
    files.some((file) => !Number.isSafeInteger(file.size) || file.size < 0) ||
    expectedArchiveSize > 0xffffffff
  )
    throw new BadRequestException('Homework archive exceeds ZIP format limits');
  const entries: Array<{
    name: Buffer;
    crc: number;
    size: number;
    offset: number;
  }> = [];
  let offset = 0;

  for (let index = 0; index < files.length; index++) {
    const name = names[index];
    const start = offset;
    const header = localHeader(name);
    yield header;
    offset += header.length;
    let crc = 0xffffffff;
    let size = 0;
    for await (const chunk of openFile(files[index])) {
      const data = Buffer.from(chunk);
      size += data.length;
      if (size > files[index].size || size > 0xffffffff)
        throw new BadRequestException(
          'Homework file size changed during download',
        );
      crc = crc32Update(crc, data);
      offset += data.length;
      yield data;
    }
    if (size !== files[index].size)
      throw new BadRequestException('Homework file is incomplete');
    crc = (crc ^ 0xffffffff) >>> 0;
    const descriptor = dataDescriptor(crc, size);
    yield descriptor;
    offset += descriptor.length;
    entries.push({ name, crc, size, offset: start });
  }

  const directoryOffset = offset;
  for (const entry of entries) {
    const header = centralHeader(
      entry.name,
      entry.crc,
      entry.size,
      entry.offset,
    );
    yield header;
    offset += header.length;
  }
  yield endRecord(entries.length, offset - directoryOffset, directoryOffset);
}
