import { BadRequestException } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  detectImageMagicBytes,
  fetchSafeRemoteAsset,
  isPrivateOrReservedIp,
  loadCertificateAssetBuffer,
  readSafeLocalAssetFile,
} from './certificate-asset-staging';

describe('certificate-asset-staging', () => {
  it('blocks private, loopback, link-local, and multicast IPs', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
  });

  it('detects PNG, JPEG, and WEBP magic bytes and rejects non-images', () => {
    expect(
      detectImageMagicBytes(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      ),
    ).toEqual({ mimeType: 'image/png', ext: 'png' });
    expect(
      detectImageMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0])),
    ).toEqual({ mimeType: 'image/jpeg', ext: 'jpg' });
    expect(detectImageMagicBytes(Buffer.from('RIFF1234WEBP', 'ascii'))).toEqual(
      { mimeType: 'image/webp', ext: 'webp' },
    );
    expect(detectImageMagicBytes(Buffer.from('%PDF-1.4'))).toBeNull();
  });

  it('rejects non-https and credentialed URLs before network access', async () => {
    await expect(
      fetchSafeRemoteAsset('http://example.com/a.png'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      fetchSafeRemoteAsset('https://user:pass@example.com/a.png'),
    ).rejects.toThrow(BadRequestException);
    await expect(
      fetchSafeRemoteAsset('https://127.0.0.1/a.png'),
    ).rejects.toThrow(BadRequestException);
  });

  it('enforces local path containment and non-empty file size', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cert-stage-test-'));
    try {
      const valid = join(dir, 'ok.png');
      writeFileSync(valid, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      const empty = join(dir, 'empty.png');
      writeFileSync(empty, Buffer.alloc(0));

      const read = await readSafeLocalAssetFile(dir, 'ok.png');
      expect(read).toHaveLength(4);
      await expect(
        readSafeLocalAssetFile(dir, '../outside.png'),
      ).rejects.toThrow(BadRequestException);
      await expect(readSafeLocalAssetFile(dir, 'empty.png')).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        loadCertificateAssetBuffer('ftp://example.com/x.png', {
          localRoot: dir,
          frontendPublicRoot: dir,
        }),
      ).rejects.toThrow(BadRequestException);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
