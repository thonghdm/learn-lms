import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StorageKeyFactory } from '../../media-storage/storage-key.factory';
import { MediaFilesService } from './media-files.service';

const COMPLETE_B2_ENV = {
  B2_ENDPOINT: 'https://s3.us-west-004.backblazeb2.com',
  B2_REGION: 'us-west-004',
  B2_BUCKET_NAME: 'lets-learn-test',
  B2_KEY_ID: 'key-id',
  B2_APPLICATION_KEY: 'app-key',
};

function makeService(env: Record<string, string | undefined>) {
  const config = new ConfigService(env);
  const b2 = {
    uploadFile: jest.fn().mockResolvedValue({ key: 'lets-learn/dev/library/images/a.png' }),
    deleteFile: jest.fn().mockResolvedValue(undefined),
    signGetObject: jest.fn(),
  };
  const service = new MediaFilesService(config, b2 as never);
  return { service, b2 };
}

describe('MediaFilesService driver configuration and routing', () => {
  it('throws ServiceUnavailableException when MEDIA_STORAGE_DRIVER=b2 with missing credentials', async () => {
    const { service } = makeService({
      MEDIA_STORAGE_DRIVER: 'b2',
      B2_ENDPOINT: COMPLETE_B2_ENV.B2_ENDPOINT,
      B2_REGION: COMPLETE_B2_ENV.B2_REGION,
    });

    expect(() => service.driver).toThrow(ServiceUnavailableException);
    expect(() => service.onModuleInit()).toThrow(
      'Media storage configuration missing: B2_BUCKET_NAME, B2_KEY_ID, B2_APPLICATION_KEY',
    );
    await expect(
      service.upload({
        originalname: 'cover.png',
        mimetype: 'image/png',
        buffer: Buffer.from('png'),
      }),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('selects b2 when MEDIA_STORAGE_DRIVER=b2 and all B2 credentials are set', () => {
    const { service } = makeService({
      MEDIA_STORAGE_DRIVER: 'b2',
      ...COMPLETE_B2_ENV,
    });

    expect(() => service.onModuleInit()).not.toThrow();
    expect(service.driver).toBe('b2');
  });

  it('preserves local development fallback when MEDIA_STORAGE_DRIVER is unset, auto, or local', () => {
    const { service: unsetLocal } = makeService({});
    expect(unsetLocal.driver).toBe('local');

    const { service: autoLocal } = makeService({
      MEDIA_STORAGE_DRIVER: 'auto',
    });
    expect(autoLocal.driver).toBe('local');

    const { service: explicitLocal } = makeService({
      MEDIA_STORAGE_DRIVER: 'local',
      ...COMPLETE_B2_ENV,
    });
    expect(explicitLocal.driver).toBe('local');

    const { service: autoB2 } = makeService({
      MEDIA_STORAGE_DRIVER: 'auto',
      ...COMPLETE_B2_ENV,
    });
    expect(autoB2.driver).toBe('b2');
  });

  it('rejects unsupported MEDIA_STORAGE_DRIVER values', () => {
    const { service } = makeService({ MEDIA_STORAGE_DRIVER: 's3' });
    expect(() => service.driver).toThrow(
      'Unsupported MEDIA_STORAGE_DRIVER: s3',
    );
  });

  it('routes historical media removal by record storageDriver', async () => {
    const localDir = mkdtempSync(join(tmpdir(), 'fl27-media-routing-'));
    try {
      const localKey = '11111111-1111-4111-8111-111111111111.png';
      writeFileSync(join(localDir, localKey), 'png');
      const { service, b2 } = makeService({
        MEDIA_STORAGE_DRIVER: 'b2',
        MEDIA_LOCAL_DIR: localDir,
        STORAGE_ENV: 'dev',
        ...COMPLETE_B2_ENV,
      });

      await service.remove({ storageDriver: 'local', storageKey: localKey });
      expect(b2.deleteFile).not.toHaveBeenCalled();

      const keyFactory = new StorageKeyFactory(
        new ConfigService({ STORAGE_ENV: 'dev' }),
      );
      const b2Key = keyFactory.buildKey(
        { purpose: 'LIBRARY_IMAGE' },
        'a.png',
        { driver: 'b2' },
      );
      await service.remove({ storageDriver: 'b2', storageKey: b2Key });
      expect(b2.deleteFile).toHaveBeenCalledWith(b2Key);
    } finally {
      rmSync(localDir, { recursive: true, force: true });
    }
  });
});
