import { BadRequestException } from '@nestjs/common';
import { MAX_MEDIA_BYTES } from '../admin/media/media-file-policy';
import { validateHomeworkFile } from './homework-file-policy';

const oleHeader = Buffer.from('d0cf11e0a1b11ae1', 'hex');
const zipHeader = Buffer.from('504b0304', 'hex');
const rar4Header = Buffer.from('526172211a0700', 'hex');
const rar5Header = Buffer.from('526172211a070100', 'hex');

describe('validateHomeworkFile', () => {
  it('accepts supported document extensions with matching signatures', () => {
    const files = [
      {
        originalname: 'assignment.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.7\n'),
      },
      {
        originalname: 'assignment.doc',
        mimetype: 'application/msword',
        buffer: oleHeader,
      },
      {
        originalname: 'assignment.docx',
        mimetype:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: zipHeader,
      },
      {
        originalname: 'assignment.ppt',
        mimetype: 'application/vnd.ms-powerpoint',
        buffer: oleHeader,
      },
      {
        originalname: 'assignment.pptx',
        mimetype:
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        buffer: zipHeader,
      },
      {
        originalname: 'assignment.zip',
        mimetype: 'application/zip',
        buffer: zipHeader,
      },
      {
        originalname: 'assignment-v4.rar',
        mimetype: 'application/vnd.rar',
        buffer: rar4Header,
      },
      {
        originalname: 'assignment-v5.rar',
        mimetype: 'application/vnd.rar',
        buffer: rar5Header,
      },
    ];

    for (const file of files) expect(validateHomeworkFile(file)).toEqual(file);
  });

  it('rejects extension, MIME, or signature mismatches', () => {
    expect(() =>
      validateHomeworkFile({
        originalname: 'assignment.pdf.exe',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.7'),
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateHomeworkFile({
        originalname: 'assignment.pdf',
        mimetype: 'application/msword',
        buffer: Buffer.from('%PDF-1.7'),
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateHomeworkFile({
        originalname: 'assignment.docx',
        mimetype:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from('<html>not a document</html>'),
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects files larger than 25 MiB', () => {
    expect(() =>
      validateHomeworkFile({
        originalname: 'assignment.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.alloc(MAX_MEDIA_BYTES + 1, 0x25),
      }),
    ).toThrow(BadRequestException);
  });
});
