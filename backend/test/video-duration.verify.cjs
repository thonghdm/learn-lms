/**
 * Isolated PostgreSQL verification for Gói 3 (#4: Lesson.videoDurationSeconds):
 *  (1) DB videoDurationSeconds set + client claims 5s -> must watch % of DB duration
 *  (2) DB videoDurationSeconds null -> fallback floor Math.max(videoRequiredSeconds, minReadMinutes * 60)
 *  (3) Prisma migration applies cleanly onto a DB containing pre-existing legacy lessons
 *  (4) CreateChapterDto validation (> 0 and <= 86400, nullable)
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/video-duration.verify.cjs
 */
require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL verification.');
}

function schemaUrl(schemaName) {
  const parsed = new URL(baseUrl);
  parsed.searchParams.set('schema', schemaName);
  return parsed.toString();
}

function deployMigrations(databaseUrl) {
  const prismaCli = require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] });
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}

const { PrismaService } = require(path.join(BACKEND_ROOT, 'dist/prisma/prisma.service'));
const { CourseCompletionService } = require(path.join(
  BACKEND_ROOT,
  'dist/progress/course-completion.service',
));
const ProgressService = require(path.join(
  BACKEND_ROOT,
  'dist/progress/progress.service',
)).default;
const { CreateChapterDto } = require(path.join(
  BACKEND_ROOT,
  'dist/admin/courses/course-builder.dto',
));

async function expectConditionError(fn, expectedRequiredSeconds, label) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected 400 LESSON_CONDITIONS_NOT_MET for: ${label}`);
  assert.equal(caught.status, 400, `Expected HTTP 400 for: ${label}, got ${caught.status}`);
  const payload = caught.getResponse ? caught.getResponse() : {};
  assert.equal(payload.code, 'LESSON_CONDITIONS_NOT_MET', `Expected code LESSON_CONDITIONS_NOT_MET for: ${label}`);
  assert.equal(
    payload.requiredSeconds,
    expectedRequiredSeconds,
    `Expected requiredSeconds=${expectedRequiredSeconds} for: ${label}, got ${payload.requiredSeconds}`,
  );
}

async function runBehaviorChecks(pass) {
  const schemaName = `e2e_viddur_${randomBytes(6).toString('hex')}`;
  const databaseUrl = schemaUrl(schemaName);
  deployMigrations(databaseUrl);

  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();
  const progressService = new ProgressService(db, new CourseCompletionService());

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });

    const author = await db.user.create({
      data: { username: 'vd_author', email: 'vd_author@test.invalid', password: 'h', role: 'admin' },
    });
    const learner = await db.user.create({
      data: { memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } }, username: 'vd_learner', email: 'vd_learner@test.invalid', password: 'h', role: 'user' },
    });

    const course = await db.course.create({
      data: {
        title: 'Video Duration Course',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        organizationId: 'default-academic',
        authorId: author.id,
      },
    });
    await db.enrollment.create({
      data: { userId: learner.id, courseId: course.id, status: 'ACTIVE' },
    });

    const videoAsset = await db.mediaAsset.create({
      data: {
        originalName: 'clip.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 2048,
        category: 'MEDIA',
        storageDriver: 'local',
        storageKey: 'test/clip.mp4',
        ownerCourseId: course.id,
        createdById: author.id,
      },
    });

    // Case (1a): DB has 300s @ 80% -> requires 240s, ignores client claiming 5s
    const lessonDbDur = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'DB Duration Video',
        order: 1,
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        videoDurationSeconds: 300,
        videoCompletionPercent: 80,
        minReadMinutes: 0,
      },
    });

    await expectConditionError(
      () =>
        progressService.updateVideoProgress(learner.id, {
          courseId: course.id,
          lessonId: lessonDbDur.id,
          watchTime: 15,
          videoDurationSeconds: 5,
          completed: true,
        }),
      240,
      'DB duration 300s @ 80% rejects client spoofed 5s',
    );

    // Seed elapsed time so anti-cheat clock allows reaching 240s naturally
    await db.videoProgress.create({
      data: {
        userId: learner.id,
        courseId: course.id,
        lessonId: lessonDbDur.id,
        watchTime: 15,
        completed: false,
      },
    });
    await db.$executeRawUnsafe(
      `UPDATE "${schemaName}"."VideoProgress" SET "createdAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '300 seconds', "updatedAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '300 seconds' WHERE "lessonId" = $1`,
      lessonDbDur.id,
    );

    const completedDbDur = await progressService.updateVideoProgress(learner.id, {
      courseId: course.id,
      lessonId: lessonDbDur.id,
      watchTime: 240,
      videoDurationSeconds: 5,
      completed: true,
    });
    assert.equal(completedDbDur.completed, true);
    pass('(1a) DB duration set (300s @ 80%) + client claims 5s -> enforces 240s from DB');

    // Case (1b): DB duration set + minReadMinutes=10 (600s) -> DB duration takes precedence (240s)
    const lessonDbOverFloor = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'DB Duration Overrides Floor',
        order: 2,
        primaryMediaId: videoAsset.id,
        videoDurationSeconds: 300,
        videoCompletionPercent: 80,
        minReadMinutes: 10,
      },
    });
    await db.videoProgress.create({
      data: {
        userId: learner.id,
        courseId: course.id,
        lessonId: lessonDbOverFloor.id,
        watchTime: 15,
        completed: false,
      },
    });
    await db.$executeRawUnsafe(
      `UPDATE "${schemaName}"."VideoProgress" SET "createdAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '300 seconds', "updatedAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '300 seconds' WHERE "lessonId" = $1`,
      lessonDbOverFloor.id,
    );
    const completedOverFloor = await progressService.updateVideoProgress(learner.id, {
      courseId: course.id,
      lessonId: lessonDbOverFloor.id,
      watchTime: 240,
      videoDurationSeconds: 5,
      completed: true,
    });
    assert.equal(completedOverFloor.completed, true);
    pass('(1b) Uploaded videoAsset + DB duration set -> ignores client 5s & prioritizes DB duration over minReadMinutes');

    // Case (2a): DB duration null, minReadMinutes=2 (120s), client claims 5s -> fallback floor 120s applies
    const lessonNullDur = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'Legacy Null Duration Video',
        order: 3,
        videoUrl: 'https://vimeo.com/123456789',
        videoDurationSeconds: null,
        videoCompletionPercent: 80,
        minReadMinutes: 2,
      },
    });
    await expectConditionError(
      () =>
        progressService.updateVideoProgress(learner.id, {
          courseId: course.id,
          lessonId: lessonNullDur.id,
          watchTime: 15,
          videoDurationSeconds: 5,
          completed: true,
        }),
      120,
      'DB duration null uses floor max(4, 120) = 120s',
    );
    await db.videoProgress.create({
      data: {
        userId: learner.id,
        courseId: course.id,
        lessonId: lessonNullDur.id,
        watchTime: 15,
        completed: false,
      },
    });
    await db.$executeRawUnsafe(
      `UPDATE "${schemaName}"."VideoProgress" SET "createdAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '300 seconds', "updatedAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '300 seconds' WHERE "lessonId" = $1`,
      lessonNullDur.id,
    );
    // Case (2b): DB duration null, client reports 200s @ 80% = 160s > 120s floor -> requires 160s
    await expectConditionError(
      () =>
        progressService.updateVideoProgress(learner.id, {
          courseId: course.id,
          lessonId: lessonNullDur.id,
          watchTime: 120,
          videoDurationSeconds: 200,
          completed: true,
        }),
      160,
      'DB duration null uses max(160, 120) = 160s',
    );
    const completedFallback = await progressService.updateVideoProgress(learner.id, {
      courseId: course.id,
      lessonId: lessonNullDur.id,
      watchTime: 120,
      videoDurationSeconds: 5,
      completed: true,
    });
    assert.equal(completedFallback.completed, true);
    pass('(2) DB duration null -> fallback floor Math.max(videoRequiredSeconds, minReadMinutes * 60) enforced');

    // Verify getCourseVideosProgress returns videoDurationSeconds cleanly
    const courseProgress = await progressService.getCourseVideosProgress(learner.id, course.id);
    const byId = new Map(courseProgress.lessons.map((l) => [l.id, l]));
    assert.equal(byId.get(lessonDbDur.id).videoDurationSeconds, 300);
    assert.equal(byId.get(lessonNullDur.id).videoDurationSeconds, null);
    pass('(2b) getCourseVideosProgress exposes videoDurationSeconds');
  } finally {
    try {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  }
}

async function runMigrationWithLegacyDataCheck(pass) {
  const schemaName = `e2e_viddur_mig_${randomBytes(6).toString('hex')}`;
  const databaseUrl = schemaUrl(schemaName);
  deployMigrations(databaseUrl);

  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();

  try {
    const orgId = 'default-academic';
    const userId = 'legacy-user-1';
    const courseId = 'legacy-course-1';
    const legacyLessonId = 'legacy-lesson-1';

    await db.organization.upsert({
      where: { id: orgId },
      update: {},
      create: { id: orgId, name: 'Academic Learning', modules: '[]' },
    });
    await db.user.create({
      data: { id: userId, username: 'legacy_u', email: 'legacy@test.invalid', password: 'h' },
    });
    await db.course.create({
      data: { id: courseId, title: 'Legacy Course', price: 0, authorId: userId },
    });

    // Roll back just the new migration to simulate a pre-existing DB with legacy lessons
    await db.$executeRawUnsafe(
      `ALTER TABLE "${schemaName}"."Lesson" DROP COLUMN "videoDurationSeconds"`,
    );
    await db.$executeRawUnsafe(
      `DELETE FROM "${schemaName}"."_prisma_migrations" WHERE "migration_name" = '20261213100000_lesson_video_duration'`,
    );

    await db.$executeRawUnsafe(
      `INSERT INTO "${schemaName}"."Lesson" ("id", "title", "order", "courseId", "videoUrl", "minReadMinutes", "updatedAt") VALUES ($1, 'Legacy Lesson', 1, $2, 'https://example.com/old.mp4', 3, NOW())`,
      legacyLessonId,
      courseId,
    );

    // Now run Prisma migration on top of legacy rows
    deployMigrations(databaseUrl);

    const legacyLesson = await db.lesson.findUnique({ where: { id: legacyLessonId } });
    assert.ok(legacyLesson);
    assert.equal(legacyLesson.title, 'Legacy Lesson');
    assert.equal(legacyLesson.minReadMinutes, 3);
    assert.equal(legacyLesson.videoDurationSeconds, null);

    const newLesson = await db.lesson.create({
      data: {
        courseId,
        title: 'New Lesson With Duration',
        order: 2,
        videoUrl: 'https://example.com/new.mp4',
        videoDurationSeconds: 185,
      },
    });
    assert.equal(newLesson.videoDurationSeconds, 185);
    pass('(3) Migration 20261213100000_lesson_video_duration runs cleanly on legacy Lesson rows (preserves null)');
  } finally {
    try {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  }
}

function runDtoValidationChecks(pass) {
  const validatePayload = (payload) =>
    validateSync(plainToInstance(CreateChapterDto, { title: 'Test', ...payload }));

  assert.equal(validatePayload({ videoDurationSeconds: 1 }).length, 0);
  assert.equal(validatePayload({ videoDurationSeconds: 330 }).length, 0);
  assert.equal(validatePayload({ videoDurationSeconds: 86_400 }).length, 0);
  assert.equal(validatePayload({ videoDurationSeconds: null }).length, 0);
  assert.equal(validatePayload({}).length, 0);

  for (const invalid of [0, -1, 86_401, 12.5]) {
    const errors = validatePayload({ videoDurationSeconds: invalid });
    assert.ok(errors.length > 0, `Expected validation error for videoDurationSeconds=${invalid}`);
  }
  pass('(4) CreateChapterDto validates videoDurationSeconds (> 0, <= 86400, integer or null)');
}

async function main() {
  let checks = 0;
  const pass = (label) => {
    checks++;
    console.log(`  [PASS] ${label}`);
  };

  await runBehaviorChecks(pass);
  await runMigrationWithLegacyDataCheck(pass);
  runDtoValidationChecks(pass);
  console.log(`\nALL ${checks} GÓI 3 VIDEO DURATION CHECKS PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
