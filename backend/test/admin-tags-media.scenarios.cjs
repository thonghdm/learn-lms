const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readdir, unlink, readFile, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const { JwtService } = require('@nestjs/jwt');
const { signSessionToken } = require('./test-auth-token.cjs');

async function verifyTagsMedia(app, db, secret, worker, storage) {
  assert.equal(process.env.MEDIA_STORAGE_DRIVER, 'local');
  assert.equal(storage.driver, 'local');
  const root = storage.localRoot;
  const base = await app.getUrl();
  const admin = await db.user.create({
    data: {
      username: 'phase2-admin',
      email: 'phase2-admin@test.invalid',
      password: 'test-hash',
      role: 'admin',
      memberships: {
        create: { organizationId: 'default-academic', role: 'admin' },
      },
    },
  });
  const sysAdminRole = await db.role.findFirstOrThrow({
    where: { isSystemAdmin: true },
  });
  await db.userRole.create({
    data: { userId: admin.id, roleId: sysAdminRole.id },
  });
  const employee = await db.user.create({
    data: {
      username: 'phase2-employee',
      email: 'phase2-employee@test.invalid',
      password: 'test-hash',
    },
  });
  const jwt = new JwtService({ secret });
  const token = await signSessionToken(db, jwt, { sub: admin.id });
  let checks = 0;
  const internalHeaders = () =>
    process.env.INTERNAL_API_KEY
      ? { 'x-internal-api-key': process.env.INTERNAL_API_KEY }
      : {};
  const api = async (method, path, body, expected = 200, bearer = token) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...internalHeaders(),
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    assert.equal(response.status, expected, `${method} ${path}: ${text}`);
    checks++;
    return text ? JSON.parse(text) : undefined;
  };
  const upload = async (name, mime, buffer, fields = {}, expected = 201) => {
    const body = new FormData();
    body.append('file', new Blob([buffer], { type: mime }), name);
    Object.entries(fields).forEach(([key, value]) => body.append(key, value));
    const response = await fetch(base + '/admin/media/upload', {
      method: 'POST',
      headers: { ...internalHeaders(), Authorization: `Bearer ${token}` },
      body,
    });
    const text = await response.text();
    assert.equal(response.status, expected, `Upload ${name}: ${text}`);
    checks++;
    return JSON.parse(text);
  };
  await api('GET', '/admin/tags', undefined, 401, null);
  const employeeToken = await signSessionToken(db, jwt, { sub: employee.id });
  for (const path of ['/admin/tags', '/admin/media'])
    await api('GET', path, undefined, 403, employeeToken);
  await api('POST', '/admin/tags', { nameI18n: { vi: '  ', en: '' } }, 400);
  await api('POST', '/admin/tags', { nameI18n: { fr: 'Wrong locale' } }, 400);
  const tag = await api(
    'POST',
    '/admin/tags',
    { nameI18n: { vi: '  An toàn  ', 'zh-TW': '安全', en: '  Safety  ' } },
    201,
  );
  assert.equal(tag.nameI18n.en, 'Safety');
  assert.equal(tag.nameI18n.vi, 'An toàn');
  assert.equal(tag.questionCount, 0);
  await api('POST', '/admin/tags', { nameI18n: { en: 'safety' } }, 409);
  await api('POST', '/admin/tags', { nameI18n: { vi: 'ＳＡＦＥＴＹ' } }, 409);
  const tag2 = await api(
    'POST',
    '/admin/tags',
    { nameI18n: { en: 'Second' } },
    201,
  );
  await api(
    'PATCH',
    `/admin/tags/${tag2.id}`,
    { nameI18n: { en: ' Safety ' } },
    409,
  );
  await api('PATCH', `/admin/tags/${tag2.id}`, { nameI18n: { en: 'Updated' } });
  assert.equal((await api('GET', '/admin/tags?search=sAfEtY')).items.length, 1);
  assert.equal(
    (await api('GET', `/admin/tags?search=${encodeURIComponent('安全')}`)).items
      .length,
    1,
  );
  assert.equal(
    (await api('GET', '/admin/tags?page=1&pageSize=1')).pagination.total,
    2,
  );
  assert.equal(
    (await api('GET', '/admin/tags?search=missing')).pagination.totalPages,
    1,
  );
  await api('GET', '/admin/tags?page=0', undefined, 400);
  const cover = await upload(
    '../../cover.PNG',
    'image/png',
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jA4sAAAAASUVORK5CYII=',
      'base64',
    ),
  );
  assert.equal(cover.storageDriver, 'local');
  assert.equal(cover.originalName, 'cover.PNG');
  assert.equal(typeof cover.sizeBytes, 'number');
  assert.equal(cover.url, `/media/assets/${cover.id}`);
  const course = await api(
    'POST',
    '/admin/courses',
    {
      title: 'Phase 2 course',
      description: 'Media and tag verification',
      instructorId: admin.id,
      price: 0,
      imageUrl: cover.url,
    },
    201,
  );
  await db.courseTag.create({ data: { courseId: course.id, tagId: tag.id } });
  assert.equal(
    (await api('GET', '/admin/tags?search=Safety')).items[0].courseCount,
    1,
  );
  await api('DELETE', `/admin/tags/${tag.id}`);
  assert.equal(await db.courseTag.count({ where: { tagId: tag.id } }), 0);
  await api('DELETE', `/admin/tags/${tag.id}`, undefined, 404);
  await api('DELETE', `/admin/tags/${tag2.id}`);
  const race = await Promise.all(
    ['Concurrent', ' concurrent '].map((name) =>
      fetch(base + '/admin/tags', {
        method: 'POST',
        headers: {
          ...internalHeaders(),
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ nameI18n: { en: name } }),
      }),
    ),
  );
  assert.deepEqual(race.map((response) => response.status).sort(), [201, 409]);
  checks += 2;

  const library = await api('GET', '/admin/media');
  assert.equal(library.folders.filter((folder) => folder.isLocked).length, 3);
  assert.equal(library.currentFolder, null);
  assert.deepEqual(library.breadcrumbs, []);
  assert.equal(library.assets[0].inUse, true);
  assert.equal(library.storageSummary.totalBytes, cover.sizeBytes);
  assert.deepEqual(
    Object.keys(library.storageSummary.breakdownByCategory).sort(),
    ['ATTENDANCE_SIGNATURE', 'EXPORT', 'HOMEWORK_SIGNATURE', 'MEDIA', 'VIDEO_TRANSCODE'],
  );
  const locked = library.folders.find((folder) => folder.isLocked);
  await api(
    'PATCH',
    `/admin/media/folders/${locked.id}`,
    { name: 'Rename' },
    403,
  );
  await api('DELETE', `/admin/media/folders/${locked.id}`, undefined, 409);
  await api('POST', '/admin/media/folders', { name: '  ' }, 400);
  const folder = await api(
    'POST',
    '/admin/media/folders',
    { name: ' Documents ' },
    201,
  );
  assert.equal(folder.name, 'Documents');
  await api('POST', '/admin/media/folders', { name: 'documents' }, 409);
  const child = await api(
    'POST',
    '/admin/media/folders',
    { name: 'Child', parentId: folder.id },
    201,
  );
  await api(
    'PATCH',
    `/admin/media/folders/${folder.id}`,
    { parentId: child.id },
    400,
  );
  await api(
    'PATCH',
    `/admin/media/folders/${folder.id}`,
    { parentId: folder.id },
    400,
  );
  await api('PATCH', `/admin/media/folders/${child.id}`, { name: 'Renamed' });
  const nested = await api('GET', `/admin/media?folderId=${child.id}`);
  assert.deepEqual(
    nested.breadcrumbs.map((item) => item.name),
    ['Documents', 'Renamed'],
  );
  await api('DELETE', `/admin/media/folders/${folder.id}`, undefined, 409);
  await api('GET', `/admin/media?folderId=${randomUUID()}`, undefined, 404);
  await api('GET', '/admin/media?category=WRONG', undefined, 400);
  for (const [name, mime, data] of [
    ['unsafe.svg', 'image/svg+xml', '<svg/>'],
    ['bad.html', 'text/html', '<html/>'],
    ['bad.js', 'text/javascript', 'alert(1)'],
    ['bad.exe', 'application/octet-stream', 'MZ'],
    ['spoof.png', 'image/png', '<svg/>'],
    ['unsafe.js', 'text/plain', 'alert(1)'],
  ])
    await upload(name, mime, Buffer.from(data), {}, 400);
  await upload('empty.txt', 'text/plain', Buffer.alloc(0), {}, 400);
  await upload(
    'large.txt',
    'text/plain',
    Buffer.alloc(25 * 1024 * 1024 + 1, 'a'),
    {},
    413,
  );
  const text = await upload(
    'notes.txt',
    'text/plain',
    Buffer.from('Safe notes'),
    { folderId: child.id, category: 'EXPORT' },
  );
  await api('DELETE', `/admin/media/folders/${child.id}`, undefined, 409);
  assert.equal(
    (
      await api(
        'GET',
        `/admin/media?folderId=${child.id}&search=NOTES&category=EXPORT`,
      )
    ).assets[0].id,
    text.id,
  );
  const unauthCover = await fetch(base + cover.url, {
    headers: internalHeaders(),
  });
  assert.equal(unauthCover.status, 404);
  const served = await fetch(base + cover.url, {
    headers: { ...internalHeaders(), Authorization: `Bearer ${token}` },
  });
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/png');
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  assert.match(served.headers.get('content-disposition'), /^inline/);
  assert.equal((await served.arrayBuffer()).byteLength, cover.sizeBytes);
  checks++;
  const attachment = await fetch(base + text.url, {
    headers: { ...internalHeaders(), Authorization: `Bearer ${token}` },
  });
  assert.equal(attachment.status, 200);
  const unauthExport = await fetch(base + text.url, {
    headers: internalHeaders(),
  });
  assert.equal(unauthExport.status, 404);
  checks++;
  assert.match(attachment.headers.get('content-disposition'), /^attachment/);
  assert.equal(await attachment.text(), 'Safe notes');
  checks++;
  const range = await fetch(base + cover.url, {
    headers: {
      ...internalHeaders(),
      Authorization: `Bearer ${token}`,
      Range: 'bytes=0-7',
    },
  });
  assert.equal(range.status, 206);
  assert.equal((await range.arrayBuffer()).byteLength, 8);
  checks++;
  await api('GET', '/media/assets/not-a-uuid', undefined, 400, null);
  await api('GET', `/media/assets/${randomUUID()}`, undefined, 404, null);
  await api('DELETE', `/admin/media/assets/${cover.id}`, undefined, 409);
  await api(
    'POST',
    '/admin/media/assets/move',
    { assetIds: [text.id], targetFolderId: randomUUID() },
    404,
  );
  await api('POST', '/admin/media/assets/move', { assetIds: [text.id] }, 400);
  await api(
    'POST',
    '/admin/media/assets/move',
    { assetIds: [text.id], targetFolderId: folder.id },
    201,
  );
  assert.equal(
    (await api('GET', `/admin/media?folderId=${folder.id}`)).assets[0].id,
    text.id,
  );
  const copy = (
    await api(
      'POST',
      '/admin/media/assets/copy',
      { assetIds: [text.id], targetFolderId: null },
      201,
    )
  ).items[0];
  assert.notEqual(copy.storageKey, text.storageKey);
  assert.equal(copy.sizeBytes, text.sizeBytes);
  assert.equal(
    (await readFile(join(root, copy.storageKey))).toString(),
    'Safe notes',
  );
  assert.equal(
    (await api('GET', '/admin/media')).storageSummary.totalBytes,
    cover.sizeBytes + text.sizeBytes + copy.sizeBytes,
  );
  await api(
    'POST',
    '/admin/media/assets/copy',
    { assetIds: [text.id, randomUUID()], targetFolderId: null },
    404,
  );
  const countBefore = await db.mediaAsset.count();
  await unlink(join(root, text.storageKey));
  const filesBefore = (await storage.listLocalOwnedFiles()).map((f) => f.key).sort();
  await api(
    'POST',
    '/admin/media/assets/copy',
    { assetIds: [cover.id, text.id], targetFolderId: null },
    404,
  );
  assert.equal(await db.mediaAsset.count(), countBefore);
  assert.deepEqual((await storage.listLocalOwnedFiles()).map((f) => f.key).sort(), filesBefore);
  await writeFile(join(root, text.storageKey), 'Safe notes');
  const lesson = await db.lesson.create({
    data: {
      title: 'Referenced media',
      order: 1,
      courseId: course.id,
      videoUrl: text.url,
    },
  });
  await api('DELETE', `/admin/media/assets/${text.id}`, undefined, 409);
  await db.mediaAsset.update({
    where: { id: copy.id },
    data: { ownerCourseId: course.id },
  });
  await api('DELETE', `/admin/media/assets/${copy.id}`, undefined, 409);
  const expired = new Date(Date.now() - 1000);
  await db.mediaAsset.updateMany({ data: { scheduledDeleteAt: expired } });
  const protectedRun = await worker.cleanupExpired();
  assert.equal(protectedRun.deleted, 0);
  assert.equal(protectedRun.skipped, 3);
  checks++;
  await db.lesson.update({
    where: { id: lesson.id },
    data: { videoUrl: null },
  });
  await db.mediaAsset.update({
    where: { id: copy.id },
    data: { ownerCourseId: null },
  });
  const cleanup = await worker.cleanupExpired();
  assert.equal(cleanup.deleted, 2);
  assert.equal(cleanup.skipped, 1);
  assert.equal(cleanup.failed, 0);
  checks++;
  assert.equal((await storage.listLocalOwnedFiles()).length, 1);
  await api('PATCH', `/admin/courses/${course.id}`, { imageUrl: '' });
  await api('DELETE', `/admin/media/assets/${cover.id}`);
  assert.equal((await storage.listLocalOwnedFiles()).length, 0);
  const missing = await upload(
    'missing.txt',
    'text/plain',
    Buffer.from('Missing fixture'),
  );
  await unlink(join(root, missing.storageKey));
  await api('GET', missing.url, undefined, 404, null);
  await api('DELETE', `/admin/media/assets/${missing.id}`);
  const hostile = await db.mediaAsset.create({
    data: {
      originalName: 'outside.txt',
      storageKey: '../outside.txt',
      mimeType: 'text/plain',
      sizeBytes: 1n,
    },
  });
  await api('GET', `/media/assets/${hostile.id}`, undefined, 400, null);
  await db.mediaAsset.delete({ where: { id: hostile.id } });
  await api('PATCH', `/admin/media/folders/${child.id}`, { parentId: null });
  await api('DELETE', `/admin/media/folders/${child.id}`);
  await api('DELETE', `/admin/media/folders/${folder.id}`);
  assert.equal((await api('GET', '/admin/media')).storageSummary.totalBytes, 0);
  assert.equal((await storage.listLocalOwnedFiles()).length, 0);
  return checks;
}
module.exports = { verifyTagsMedia };
