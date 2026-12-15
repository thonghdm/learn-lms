import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  buildContentDisposition,
  isFutureUtcCalendarDate,
  MAX_EXTERNAL_CERT_BYTES,
  parseStrictCalendarDate,
  resolveSafeExternalCertPath,
  validateExternalCertificateFile,
} from './external-certificate-file.policy';
import { LearnerCertificatesService } from './learner-certificates.service';

describe('external certificate file and date policy', () => {
  it('accepts valid PDF, JPG, and PNG files and normalizes metadata', () => {
    const pdf = validateExternalCertificateFile({
      originalname: '../my cert (1).pdf',
      mimetype: 'APPLICATION/PDF',
      size: 9,
      buffer: Buffer.from('%PDF-1.7\n'),
    });
    expect(pdf.mimetype).toBe('application/pdf');
    expect(pdf.extension).toBe('.pdf');
    expect(pdf.originalname).toBe('my cert (1).pdf');

    const jpg = validateExternalCertificateFile({
      originalname: 'photo.JPEG',
      mimetype: 'image/jpg',
      size: 4,
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    });
    expect(jpg.mimetype).toBe('image/jpeg');
    expect(jpg.extension).toBe('.jpg');

    const png = validateExternalCertificateFile({
      originalname: 'scan.png',
      mimetype: 'image/png',
      size: 8,
      buffer: Buffer.from('89504e470d0a1a0a', 'hex'),
    });
    expect(png.mimetype).toBe('image/png');
    expect(png.extension).toBe('.png');
  });

  it('rejects empty, oversized, spoofed, and unsupported files', () => {
    expect(() => validateExternalCertificateFile(undefined)).toThrow(
      BadRequestException,
    );
    expect(() =>
      validateExternalCertificateFile({
        originalname: 'empty.pdf',
        mimetype: 'application/pdf',
        size: 0,
        buffer: Buffer.alloc(0),
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateExternalCertificateFile({
        originalname: 'big.pdf',
        mimetype: 'application/pdf',
        size: MAX_EXTERNAL_CERT_BYTES + 1,
        buffer: Buffer.concat([
          Buffer.from('%PDF-'),
          Buffer.alloc(MAX_EXTERNAL_CERT_BYTES),
        ]),
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateExternalCertificateFile({
        originalname: 'shell.svg',
        mimetype: 'image/svg+xml',
        size: 5,
        buffer: Buffer.from('<svg>'),
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateExternalCertificateFile({
        originalname: 'fake.png',
        mimetype: 'image/png',
        size: 8,
        buffer: Buffer.from('<html></html>'),
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateExternalCertificateFile({
        originalname: 'mismatch.jpg',
        mimetype: 'image/png',
        size: 4,
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects path traversal storage keys and builds safe Content-Disposition', () => {
    expect(
      resolveSafeExternalCertPath('/tmp/certs', '../secret.pdf'),
    ).toBeNull();
    expect(
      resolveSafeExternalCertPath('/tmp/certs', 'sub/file.pdf'),
    ).toBeNull();
    expect(resolveSafeExternalCertPath('/tmp/certs', 'a\\b.pdf')).toBeNull();
    expect(
      resolveSafeExternalCertPath('/tmp/certs', 'valid-key_1.pdf'),
    ).not.toBeNull();
    expect(buildContentDisposition('Chứng chỉ "A".pdf', true)).toContain(
      'inline; filename="',
    );
    expect(buildContentDisposition('payload.html', false)).toContain(
      'attachment; filename="payload.html"',
    );
  });

  it('validates strict calendar dates without silent rollover', () => {
    const valid = parseStrictCalendarDate('2025-02-28', 'issuedAt');
    expect(valid.toISOString()).toBe('2025-02-28T00:00:00.000Z');
    expect(() =>
      parseStrictCalendarDate('2025-02-30', 'issuedAt'),
    ).toThrow(BadRequestException);
    expect(() =>
      parseStrictCalendarDate('2025-04-31', 'expiresAt'),
    ).toThrow(BadRequestException);
    expect(() =>
      parseStrictCalendarDate('not-a-date', 'issuedAt'),
    ).toThrow(BadRequestException);

    const now = new Date('2026-12-15T10:00:00.000Z');
    expect(
      isFutureUtcCalendarDate(new Date('2026-12-15T00:00:00.000Z'), now),
    ).toBe(false);
    expect(
      isFutureUtcCalendarDate(new Date('2026-12-16T00:00:00.000Z'), now),
    ).toBe(true);
  });
});

describe('external certificate ambiguous commit and reference-checked cleanup', () => {
  function makeService(overrides: Record<string, unknown> = {}) {
    const db = {
      authSession: {
        findFirst: jest.fn().mockResolvedValue({ id: 'sess-1' }),
      },
      user: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'user-1',
          email: 'u1@test.invalid',
        }),
      },
      organization: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ modules: JSON.stringify(['certifications']) }),
      },
      certificate: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({
          id: 'cert-1',
          source: 'EXTERNAL',
          approvalStatus: 'PENDING',
          courseTitle: 'Cert',
          issuerName: 'Org',
          issuedAt: new Date('2025-01-01T00:00:00.000Z'),
          expiresAt: null,
          fileName: 'cert.pdf',
          fileMimeType: 'application/pdf',
        }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
      },
      $transaction: jest.fn(),
      ...overrides,
    };
    const rbac = { mutate: jest.fn() };
    const service = new LearnerCertificatesService(db as never, rbac as never);
    return { db, service };
  }

  it('preserves uploaded file when transaction ACK fails after commitPending', async () => {
    const { db, service } = makeService();
    db.$transaction.mockImplementationOnce(
      async (run: (tx: typeof db) => Promise<unknown>) => {
        await run(db);
        throw new Error('lost commit ACK');
      },
    );
    const removeSpy = jest.spyOn(
      service as unknown as {
        removeUnreferencedFile: (key: string) => Promise<boolean>;
      },
      'removeUnreferencedFile',
    );

    await expect(
      service.createExternal(
        'user-1',
        {
          title: 'AWS Cert',
          issuerName: 'AWS',
          issuedAt: '2025-01-01',
        },
        {
          originalname: 'aws.pdf',
          mimetype: 'application/pdf',
          size: 9,
          buffer: Buffer.from('%PDF-1.7\n'),
        },
        'sess-1',
      ),
    ).rejects.toThrow('lost commit ACK');
    expect(removeSpy).not.toHaveBeenCalled();
  });

  it('fails closed during file cleanup when reference count errors or is non-zero', async () => {
    const { db, service } = makeService();
    const removeFn = (
      service as unknown as {
        removeUnreferencedFile: (key: string) => Promise<boolean>;
      }
    ).removeUnreferencedFile.bind(service);

    db.certificate.count.mockRejectedValueOnce(new Error('db offline'));
    await expect(removeFn('some-key.pdf')).resolves.toBe(false);

    db.certificate.count.mockResolvedValueOnce(1);
    await expect(removeFn('some-key.pdf')).resolves.toBe(false);
  });

  it('rejects future issuedAt and disabled certifications module before writing files', async () => {
    const { db, service } = makeService();
    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const validFile = {
      originalname: 'aws.pdf',
      mimetype: 'application/pdf',
      size: 9,
      buffer: Buffer.from('%PDF-1.7\n'),
    };

    await expect(
      service.createExternal(
        'user-1',
        { title: 'Future Cert', issuerName: 'AWS', issuedAt: tomorrow },
        validFile,
        'sess-1',
      ),
    ).rejects.toThrow(BadRequestException);

    db.organization.findUnique.mockResolvedValueOnce({
      modules: JSON.stringify([]),
    });
    await expect(
      service.createExternal(
        'user-1',
        { title: 'Disabled Cert', issuerName: 'AWS', issuedAt: '2025-01-01' },
        validFile,
        'sess-1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});
