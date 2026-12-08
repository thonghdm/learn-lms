import { BadRequestException } from '@nestjs/common';
import { MAX_MEDIA_BYTES } from '../admin/media/media-file-policy';
import { validateHomeworkFile } from './homework-file-policy';

const oleHeader = Buffer.from('d0cf11e0a1b11ae1', 'hex');
const zipHeader = Buffer.from('504b0304', 'hex');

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
