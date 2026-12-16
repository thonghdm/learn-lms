// Run after building: node --test test/media-storage.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ConfigService } = require('@nestjs/config');
const {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} = require('@aws-sdk/client-s3');
const {
  MediaStorageService,
} = require('../dist/media-storage/media-storage.service');

const settings = {
  B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com',
  B2_REGION: 'us-east-005',
  B2_BUCKET_NAME: 'navi-shop',
  B2_KEY_ID: 'test-key-id',
  B2_APPLICATION_KEY: 'test-secret',
};
const key = 'lets-learn/2026-12-07/00000000-0000-4000-8000-000000000000.pdf';
const deletableKey =
  'lms/development/library/images/00000000-0000-4000-8000-000000000000.png';
const file = {
  originalname: '../../Cover.PNG',
  buffer: Buffer.from('image'),
  mimetype: 'image/png',
};

test('B2 base service (no external requests)', async (t) => {
  const service = new MediaStorageService(new ConfigService(settings));
  t.after(() => service.onModuleDestroy());

  await t.test(
    'configuration is lazy and endpoint must match region',
    async () => {
      const unconfigured = new MediaStorageService(
        new ConfigService({ B2_ENDPOINT: '' }),
      );
      await assert.rejects(unconfigured.signGetObject(key), /B2_ENDPOINT/);
      unconfigured.onModuleDestroy();
      const invalid = new MediaStorageService(
        new ConfigService({ ...settings, B2_REGION: 'us-west-004' }),
      );
      await assert.rejects(
        invalid.signGetObject(key),
        /B2_ENDPOINT must match B2_REGION/,
      );
      invalid.onModuleDestroy();
    },
  );

  await t.test(
    'uploads generate unique managed keys and preserve content',
    async (t) => {
      const calls = [];
      t.mock.method(S3Client.prototype, 'send', async (command) => {
        calls.push(command);
        return {};
      });
      const first = await service.uploadFile(file);
      const second = await service.uploadFile(file);
      assert.match(
        first.key,
        /^lms\/(?:development|test|staging|production)\/library\/images\/[0-9a-f-]{36}\.png$/,
      );
      assert.notEqual(first.key, second.key);
      assert.ok(calls[0] instanceof PutObjectCommand);
      assert.equal(calls[0].input.Bucket, settings.B2_BUCKET_NAME);
      assert.equal(calls[0].input.Key, first.key);
      assert.equal(calls[0].input.Body, file.buffer);
      assert.equal(calls[0].input.ContentType, file.mimetype);
      assert.equal(calls[0].input.Metadata['original-name'], 'Cover.PNG');
    },
  );

  await t.test('rejects empty files and invalid MIME types', async () => {
    await assert.rejects(
      service.uploadFile({ ...file, buffer: Buffer.alloc(0) }),
      /non-empty/,
    );
    await assert.rejects(
      service.uploadFile({ ...file, mimetype: 'text/html\r\nInjected: x' }),
      /valid MIME/,
    );
  });

  await t.test(
    'rejects foreign keys, traversal, and arbitrary URLs',
    async () => {
      for (const value of [
        'uploads/shop.png',
        '../shop.png',
        `${key}/../shop.png`,
        `https://example.com/${key}`,
      ]) {
        await assert.rejects(
          service.deleteFile(value),
          /Invalid LMS media key/,
        );
        await assert.rejects(
          service.signGetObject(value),
          /Invalid LMS media key/,
        );
      }
    },
  );

  await t.test('validates signed URL lifetime', async () => {
    for (const ttl of [0, -1, 21601, 1.5, NaN]) {
      await assert.rejects(service.signGetObject(key, ttl), /URL lifetime/);
    }
  });

  await t.test('signs private GET URLs with the correct expiry', async () => {
    const result = await service.signGetObject(key, 3600);
    const url = new URL(result.url);
    assert.equal(url.origin, settings.B2_ENDPOINT);
    assert.equal(url.pathname, `/navi-shop/${key}`);
    assert.equal(url.searchParams.get('X-Amz-Expires'), '3600');
    assert.ok(url.searchParams.has('X-Amz-Signature'));
    assert.ok(Date.parse(result.expiresAt) - Date.now() > 3590000);
    assert.ok(!result.url.includes(settings.B2_APPLICATION_KEY));
  });

  await t.test('deletes only the supplied managed key', async (t) => {
    const calls = [];
    t.mock.method(S3Client.prototype, 'send', async (command) => {
      calls.push(command);
      return {};
    });
    await assert.rejects(service.deleteFile(key), /Invalid LMS media key/);
    await service.deleteFile(deletableKey);
    assert.ok(calls[0] instanceof DeleteObjectCommand);
    assert.deepEqual(calls[0].input, {
      Bucket: settings.B2_BUCKET_NAME,
      Key: deletableKey,
    });
  });

  await t.test('lists only application-owned prefixes', async (t) => {
    const calls = [];
    t.mock.method(S3Client.prototype, 'send', async (command) => {
      calls.push(command);
      return {
        Contents: [
          { Key: 'lms/development/library/images/', Size: 0 },
          { Key: 'lms/development/library/images/00000000-0000-4000-8000-000000000001.png', Size: 5 },
        ],
        IsTruncated: false,
      };
    });
    await assert.rejects(service.listObjects(''), /Invalid LMS media prefix/);
    await assert.rejects(service.listObjects('foreign-app/'), /Invalid LMS media prefix/);
    const listed = await service.listObjects('lms/development/');
    assert.ok(calls[0] instanceof ListObjectsV2Command);
    assert.equal(listed.length, 1);
    assert.equal(
      listed[0].key,
      'lms/development/library/images/00000000-0000-4000-8000-000000000001.png',
    );
  });

  await t.test(
    'provider errors do not expose underlying details',
    async (t) => {
      t.mock.method(S3Client.prototype, 'send', async () => {
        throw new Error('sensitive-provider-details');
      });
      await assert.rejects(service.uploadFile(file), {
        message: 'B2 media upload failed',
      });
      await assert.rejects(service.deleteFile(deletableKey), {
        message: 'B2 media deletion failed',
      });
    },
  );
});
