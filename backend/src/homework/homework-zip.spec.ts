import { createHomeworkZip } from './homework-zip';

describe('createHomeworkZip', () => {
  it('streams safe, unique filenames with valid stored ZIP records', async () => {
    const files = [
      { originalName: '../report.pdf', size: 5, content: 'hello' },
      { originalName: 'report.pdf', size: 3, content: 'zip' },
    ];
    const chunks: Buffer[] = [];
    for await (const chunk of createHomeworkZip(files, async function* (file) {
      yield Buffer.from(file.content);
    })) {
      chunks.push(chunk);
    }

    const archive = Buffer.concat(chunks);
    expect(archive.readUInt32LE(0)).toBe(0x04034b50);
    const firstNameSize = archive.readUInt16LE(26);
    expect(archive.subarray(30, 30 + firstNameSize).toString()).toBe(
      'report.pdf',
    );
    const firstDataOffset = 30 + firstNameSize;
    expect(
      archive.subarray(firstDataOffset, firstDataOffset + 5).toString(),
    ).toBe('hello');
    const firstDescriptor = firstDataOffset + 5;
    expect(archive.readUInt32LE(firstDescriptor)).toBe(0x08074b50);
    expect(archive.readUInt32LE(firstDescriptor + 4)).toBe(0x3610a686);

    const secondHeader = firstDescriptor + 16;
    expect(archive.readUInt32LE(secondHeader)).toBe(0x04034b50);
    const secondNameSize = archive.readUInt16LE(secondHeader + 26);
    expect(
      archive
        .subarray(secondHeader + 30, secondHeader + 30 + secondNameSize)
        .toString(),
    ).toBe('report (2).pdf');
    expect(archive.readUInt32LE(archive.length - 22)).toBe(0x06054b50);
  });

  it('rejects file metadata that exceeds ZIP format limits', async () => {
    const generator = createHomeworkZip(
      [{ originalName: 'large.pdf', size: 0xffffffff }],
      async function* () {},
    );
    await expect(generator.next()).rejects.toThrow(
      'Homework archive exceeds ZIP format limits',
    );
  });
});
