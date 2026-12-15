require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dotenv = require('dotenv');
const { ValidationPipe } = require('@nestjs/common');
const { Test } = require('@nestjs/testing');
const request = require('supertest');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error(
    'Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL verification.',
  );
}

function schemaUrl(schemaName) {
  const parsed = new URL(baseUrl);
  parsed.searchParams.set('schema', schemaName);
  return parsed.toString();
}

function deployMigrations(databaseUrl) {
  const prismaCli = require.resolve('prisma/build/index.js', {
    paths: [BACKEND_ROOT],
  });
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}

const { PrismaService } = require(
  path.join(BACKEND_ROOT, 'dist/prisma/prisma.service'),
);
const { AppModule } = require(path.join(BACKEND_ROOT, 'dist/app.module'));
const { JwtService } = require(
  path.join(BACKEND_ROOT, 'node_modules/@nestjs/jwt'),
);
const { jwtConstants } = require(
  path.join(BACKEND_ROOT, 'dist/auth/constants'),
);
const { signSessionToken } = require(
  path.join(__dirname, 'test-auth-token.cjs'),
);
const { CoursesService } = require(
  path.join(BACKEND_ROOT, 'dist/courses/courses.service'),
);
const { CourseBuilderService } = require(
  path.join(BACKEND_ROOT, 'dist/admin/courses/course-builder.service'),
);
const { EnrollmentsService } = require(
  path.join(BACKEND_ROOT, 'dist/enrollments/enrollments.service'),
);
const ProgressService = require(
  path.join(BACKEND_ROOT, 'dist/progress/progress.service'),
).default;
const {
  lockAcademicCourse,
  deleteUnusedAcademicCourse,
  deleteAcademicLessonSafe,
} = require(path.join(BACKEND_ROOT, 'dist/courses/academic-course-lifecycle'));

async function run() {
  const schemaName = `e2e_fl16_${randomBytes(6).toString('hex')}`;
  const databaseUrl = schemaUrl(schemaName);
  deployMigrations(databaseUrl);

  const mediaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fl16-media-'));
  process.env.MEDIA_STORAGE_DRIVER = 'local';
  process.env.MEDIA_LOCAL_DIR = mediaDir;
  process.env.DATABASE_URL = databaseUrl;
  process.env.TRAINING_WORKER_ENABLED = 'false';
  process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
  process.env.EMAIL_ENABLED = 'false';
  process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
  const internalKey = `fl16-test-key-${randomBytes(8).toString('hex')}`;
  process.env.INTERNAL_API_KEY = internalKey;

  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();
  console.log('FL16: db connected');

  let app;
  const originalFetch = global.fetch;

  try {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    console.log('FL16: app initialized');

    const jwt = new JwtService({ secret: jwtConstants.secret });
    const req = () => request(app.getHttpServer());
    const authHeaders = (token) => ({
      Authorization: `Bearer ${token}`,
      'x-internal-api-key': internalKey,
    });

    const sysRole = await db.role.findFirstOrThrow({
      where: { isSystemAdmin: true },
    });
    const viewerRole = await db.role.create({
      data: {
        code: 'fl16-viewer',
        nameI18n: { vi: 'FL16 Course Viewer' },
        level: 50,
        permissions: { course: { view: true } },
      },
    });
    const creatorOnlyRole = await db.role.create({
      data: {
        code: 'fl16-creator-only',
        nameI18n: { vi: 'FL16 Course Creator Only' },
        level: 50,
        permissions: { course: { view: true, create: true } },
      },
    });
    const editorRole = await db.role.create({
      data: {
        code: 'fl16-editor',
        nameI18n: { vi: 'FL16 Course Editor' },
        level: 50,
        permissions: {
          course: { view: true, create: true, update: true, delete: true },
        },
      },
    });

    const admin = await db.user.create({
      data: {
        username: 'fl16-admin',
        email: 'fl16-admin@example.test',
        password: 'x',
        role: 'admin',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'admin',
            active: true,
          },
        },
        userRoles: { create: { roleId: sysRole.id } },
      },
    });
    const viewer = await db.user.create({
      data: {
        username: 'fl16-viewer',
        email: 'fl16-viewer@example.test',
        password: 'x',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'learner',
            active: true,
          },
        },
        userRoles: { create: { roleId: viewerRole.id } },
      },
    });
    const creatorOnly = await db.user.create({
      data: {
        username: 'fl16-creator',
        email: 'fl16-creator@example.test',
        password: 'x',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'learner',
            active: true,
          },
        },
        userRoles: { create: { roleId: creatorOnlyRole.id } },
      },
    });
    const editor = await db.user.create({
      data: {
        username: 'fl16-editor',
        email: 'fl16-editor@example.test',
        password: 'x',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'learner',
            active: true,
          },
        },
        userRoles: { create: { roleId: editorRole.id } },
      },
    });
    const instA = await db.user.create({
      data: {
        username: 'fl16-inst-a',
        email: 'fl16-inst-a@example.test',
        password: 'x',
        role: 'instructor',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'instructor',
            active: true,
          },
        },
      },
    });
    const instB = await db.user.create({
      data: {
        username: 'fl16-inst-b',
        email: 'fl16-inst-b@example.test',
        password: 'x',
        role: 'instructor',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'instructor',
            active: true,
          },
        },
      },
    });
    const learner = await db.user.create({
      data: {
        username: 'fl16-learner',
        email: 'fl16-learner@example.test',
        password: 'x',
        role: 'student',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'learner',
            active: true,
          },
        },
      },
    });

    const adminToken = await signSessionToken(db, jwt, { sub: admin.id });
    const viewerToken = await signSessionToken(db, jwt, { sub: viewer.id });
    const creatorToken = await signSessionToken(db, jwt, {
      sub: creatorOnly.id,
    });
    const editorToken = await signSessionToken(db, jwt, { sub: editor.id });
    const instAToken = await signSessionToken(db, jwt, { sub: instA.id });
    const instBToken = await signSessionToken(db, jwt, { sub: instB.id });
    const learnerToken = await signSessionToken(db, jwt, { sub: learner.id });

    const privateOrg = await db.organization.create({
      data: { name: 'FL16 Private Org', modules: '[]' },
    });
    const privateCourse = await db.course.create({
      data: {
        title: 'Private Course',
        authorId: instA.id,
        organizationId: privateOrg.id,
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
      },
    });

    await req()
      .get(`/admin/courses/${privateCourse.id}`)
      .set(authHeaders(adminToken))
      .expect(404);
    await req()
      .patch(`/admin/courses/${privateCourse.id}`)
      .set(authHeaders(adminToken))
      .send({ title: 'X' })
      .expect(404);
    await req()
      .delete(`/admin/courses/${privateCourse.id}`)
      .set(authHeaders(adminToken))
      .expect(404);

    await req().get('/admin/lessons').set(authHeaders(viewerToken)).expect(200);
    await req()
      .get('/admin/lessons')
      .set(authHeaders(learnerToken))
      .expect(403);
    await req()
      .post('/admin/lessons')
      .set(authHeaders(viewerToken))
      .send({ title: 'No', description: 'No', courseId: privateCourse.id })
      .expect(403);

    const internalCourse = await db.course.create({
      data: {
        title: 'Internal Published',
        description: 'Internal desc',
        authorId: instA.id,
        organizationId: 'default-academic',
        price: 0,
        status: 'PUBLISHED',
        isPublic: false,
      },
    });
    await req()
      .patch(`/courses/${internalCourse.id}`)
      .set(authHeaders(instAToken))
      .send({ title: 'Internal Published Updated' })
      .expect(200);
    const afterLegacyPatch = await db.course.findUniqueOrThrow({
      where: { id: internalCourse.id },
    });
    assert.equal(afterLegacyPatch.isPublic, false);

    await req()
      .patch(`/courses/${internalCourse.id}`)
      .set(authHeaders(instBToken))
      .send({ title: 'Hijack' })
      .expect(403);

    const archivedCert = await db.certificateTemplate.create({
      data: { nameI18n: { vi: 'Arch Cert' }, status: 'ARCHIVED' },
    });
    const activeCert = await db.certificateTemplate.create({
      data: { nameI18n: { vi: 'Act Cert' }, status: 'ACTIVE' },
    });
    const archivedSurvey = await db.surveyTemplate.create({
      data: {
        nameI18n: { vi: 'Arch Surv' },
        status: 'ARCHIVED',
        questionsJson: [],
      },
    });
    const activeSurvey = await db.surveyTemplate.create({
      data: {
        nameI18n: { vi: 'Act Surv' },
        status: 'ACTIVE',
        questionsJson: [],
      },
    });

    await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'Bad Cert',
        description: 'Desc',
        instructorId: instA.id,
        certificateTemplateId: archivedCert.id,
      })
      .expect(400);

    await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'Bad Survey',
        description: 'Desc',
        instructorId: instA.id,
        surveyTemplateId: archivedSurvey.id,
      })
      .expect(400);

    await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'B017 Attendance',
        description: 'Desc',
        instructorId: instA.id,
        requireAttendanceForCompletion: true,
      })
      .expect(400);

    await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'Bad Image',
        description: 'Desc',
        instructorId: instA.id,
        imageUrl: 'javascript:alert(1)',
      })
      .expect(400);

    const tag = await db.tag.create({ data: { nameI18n: { vi: 'Safety' } } });
    const sigAsset = await db.mediaAsset.create({
      data: {
        originalName: 'sig.png',
        storageKey: `sig-${randomBytes(4).toString('hex')}.png`,
        mimeType: 'image/png',
        sizeBytes: 120n,
        category: 'ATTENDANCE_SIGNATURE',
      },
    });
    const validMedia = await db.mediaAsset.create({
      data: {
        originalName: 'video.mp4',
        storageKey: `vid-${randomBytes(4).toString('hex')}.mp4`,
        mimeType: 'video/mp4',
        sizeBytes: 1024n,
        category: 'MEDIA',
      },
    });

    const createdCourseRes = await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'FL16 Full Course',
        code: 'fl16-01',
        description: 'Course description',
        instructorId: instA.id,
        enrollmentMode: 'APPROVAL_REQUIRED',
        primaryLanguage: 'en',
        certificationEnabled: true,
        certificateTemplateId: activeCert.id,
        surveyTemplateId: activeSurvey.id,
        tagIds: [tag.id],
      })
      .expect(201);
    const courseId = createdCourseRes.body.id;

    await req()
      .post(`/admin/courses/${courseId}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Bad Sig Media', primaryMediaId: sigAsset.id })
      .expect(400);

    await req()
      .post(`/admin/courses/${courseId}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Bad Video URL', videoUrl: 'javascript:alert(1)' })
      .expect(400);

    const ch1Res = await req()
      .post(`/admin/courses/${courseId}/chapters`)
      .set(authHeaders(adminToken))
      .send({
        title: 'Chapter 1',
        description: 'Desc 1',
        content: 'Body 1',
        minReadMinutes: 5,
        videoCompletionPercent: 80,
        videoDurationSeconds: 120,
        primaryMediaId: validMedia.id,
      })
      .expect(201);
    const ch2Res = await req()
      .post(`/admin/courses/${courseId}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Chapter 2', content: 'Body 2' })
      .expect(201);

    await req()
      .patch(`/admin/lessons/${ch1Res.body.id}`)
      .set(authHeaders(adminToken))
      .send({ courseId: internalCourse.id })
      .expect(404);

    await req()
      .put(`/admin/courses/${courseId}/chapters/reorder`)
      .set(authHeaders(adminToken))
      .send({ orderedIds: [ch1Res.body.id, ch1Res.body.id] })
      .expect(400);
    await req()
      .put(`/admin/courses/${courseId}/chapters/reorder`)
      .set(authHeaders(adminToken))
      .send({ orderedIds: [ch2Res.body.id, ch1Res.body.id] })
      .expect(200);

    const dupRes = await req()
      .post(`/admin/courses/${courseId}/duplicate`)
      .set(authHeaders(adminToken))
      .expect(201);
    assert.equal(dupRes.body.status, 'DRAFT');
    assert.equal(dupRes.body.isPublic, false);
    assert.equal(dupRes.body.enrollmentMode, 'APPROVAL_REQUIRED');
    assert.equal(dupRes.body.certificationEnabled, true);
    assert.equal(dupRes.body.certificateTemplateId, activeCert.id);
    assert.equal(dupRes.body.surveyTemplateId, activeSurvey.id);
    const dupLessons = await db.lesson.findMany({
      where: { courseId: dupRes.body.id },
      orderBy: { order: 'asc' },
    });
    assert.equal(dupLessons.length, 2);
    assert.equal(dupLessons[0].title, 'Chapter 2');
    assert.equal(dupLessons[1].primaryMediaId, validMedia.id);
    assert.equal(dupLessons[1].videoDurationSeconds, 120);

    const csvDupHeaders = Buffer.from(
      'title,Tiêu đề chương\nRow 1,Row 1\n',
      'utf8',
    );
    await req()
      .post(`/admin/courses/${dupRes.body.id}/chapters/import/preview`)
      .set(authHeaders(adminToken))
      .attach('file', csvDupHeaders, 'dup.csv')
      .expect(400);

    const foldersBeforePreview = await db.mediaFolder.count();
    const csvValid = Buffer.from(
      'title,content\nImported Ch,Hello world\n',
      'utf8',
    );
    const previewRes = await req()
      .post(`/admin/courses/${dupRes.body.id}/chapters/import/preview`)
      .set(authHeaders(adminToken))
      .attach('file', csvValid, 'chapters.csv')
      .expect(201);
    assert.equal(previewRes.body.canCommit, true);
    assert.equal(await db.mediaFolder.count(), foldersBeforePreview);

    const commitRes = await req()
      .post(`/admin/courses/${dupRes.body.id}/chapters/import/commit`)
      .set(authHeaders(adminToken))
      .attach('file', csvValid, 'chapters.csv')
      .expect(201);
    assert.equal(commitRes.body.createdCount, 1);

    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        model: 'mock-model',
        usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
        choices: [
          {
            message: {
              content: JSON.stringify({
                title: 'AI Course',
                description: 'AI Desc',
                chapters: [
                  { title: 'AI Ch 1', summary: 'Sum', estimatedMinutes: 10 },
                ],
              }),
            },
          },
        ],
      }),
    });

    await req()
      .post('/admin/courses/ai-wizard/outline')
      .set(authHeaders(creatorToken))
      .send({
        topic: 'Test Topic',
        difficulty: 'BEGINNER',
        primaryLanguage: 'vi',
        chapterCount: 1,
        mediaAssetIds: [sigAsset.id],
      })
      .expect(404);

    const outlineRes = await req()
      .post('/admin/courses/ai-wizard/outline')
      .set(authHeaders(creatorToken))
      .send({
        topic: 'Test Topic',
        difficulty: 'BEGINNER',
        primaryLanguage: 'vi',
        chapterCount: 1,
      })
      .expect(201);
    assert.equal(outlineRes.body.outline.title, 'AI Course');

    await req()
      .post('/admin/courses/ai-wizard/finalize')
      .set(authHeaders(creatorToken))
      .send({
        title: 'AI Final',
        description: 'AI Desc',
        status: 'PUBLISHED',
        chapters: [{ title: 'Ch 1', content: 'Body 1' }],
      })
      .expect(403);

    const aiDraftRes = await req()
      .post('/admin/courses/ai-wizard/finalize')
      .set(authHeaders(creatorToken))
      .send({
        title: 'AI Final Draft',
        description: 'AI Desc',
        status: 'DRAFT',
        chapters: [{ title: 'Ch 1', content: 'Body 1' }],
      })
      .expect(201);
    assert.equal(aiDraftRes.body.status, 'DRAFT');

    await req()
      .delete(`/admin/courses/${aiDraftRes.body.id}`)
      .set(authHeaders(adminToken))
      .expect(200);

    await db.videoProgress.create({
      data: {
        userId: learner.id,
        courseId,
        lessonId: ch1Res.body.id,
        completed: true,
        watchTime: 100,
      },
    });
    await req()
      .delete(`/admin/courses/${courseId}/chapters/${ch1Res.body.id}`)
      .set(authHeaders(adminToken))
      .expect(409);
    await req()
      .delete(`/admin/lessons/${ch1Res.body.id}`)
      .set(authHeaders(adminToken))
      .expect(409);
    await req()
      .delete(`/admin/courses/${courseId}`)
      .set(authHeaders(adminToken))
      .expect(409);

    const certOnlyCourse = await db.course.create({
      data: {
        title: 'Cert Only',
        authorId: instA.id,
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: learner.id,
        courseId: certOnlyCourse.id,
        courseTitle: 'Cert Only',
      },
    });
    await req()
      .delete(`/admin/courses/${certOnlyCourse.id}`)
      .set(authHeaders(adminToken))
      .expect(409);

    const enrollmentsSvc = moduleRef.get(EnrollmentsService);
    const progressSvc = moduleRef.get(ProgressService);
    const builderSvc = moduleRef.get(CourseBuilderService);

    console.log('FL16: starting Case A');

    const raceCourseA = await db.course.create({
      data: {
        title: 'Race A',
        authorId: instA.id,
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'PUBLIC',
      },
    });
    let releaseLockA;
    const lockHeldA = new Promise((r) => {
      releaseLockA = r;
    });
    let signalLockedA;
    const lockedReadyA = new Promise((r) => {
      signalLockedA = r;
    });
    const txDeleteA = db.$transaction(async (tx) => {
      await lockAcademicCourse(tx, raceCourseA.id);
      signalLockedA();
      await lockHeldA;
      return deleteUnusedAcademicCourse(tx, raceCourseA.id);
    });
    await lockedReadyA;
    const enrollPromiseA = enrollmentsSvc
      .enroll(learner.id, raceCourseA.id)
      .catch((e) => e);
    await new Promise((r) => setTimeout(r, 80));
    releaseLockA();
    await txDeleteA;
    const enrollResultA = await enrollPromiseA;
    assert.equal(enrollResultA.status, 404);
    assert.equal(
      await db.enrollment.count({ where: { courseId: raceCourseA.id } }),
      0,
    );
    console.log('FL16: Case A done, starting Case B');

    const raceCourseB = await db.course.create({
      data: {
        title: 'Race B',
        authorId: instA.id,
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const raceLessonB = await db.lesson.create({
      data: {
        courseId: raceCourseB.id,
        title: 'Race Lesson B',
        order: 0,
        minReadMinutes: 0,
      },
    });
    await db.enrollment.create({
      data: { userId: learner.id, courseId: raceCourseB.id, status: 'ACTIVE' },
    });
    let releaseLockB;
    const lockHeldB = new Promise((r) => {
      releaseLockB = r;
    });
    let signalLockedB;
    const lockedReadyB = new Promise((r) => {
      signalLockedB = r;
    });
    const txDeleteB = db.$transaction(async (tx) => {
      await lockAcademicCourse(tx, raceCourseB.id);
      signalLockedB();
      await lockHeldB;
      return deleteAcademicLessonSafe(tx, raceCourseB.id, raceLessonB.id);
    });
    await lockedReadyB;
    const progressPromiseB = progressSvc
      .updateVideoProgress(learner.id, {
        courseId: raceCourseB.id,
        lessonId: raceLessonB.id,
        watchTime: 60,
        completed: true,
      })
      .catch((e) => e);
    await new Promise((r) => setTimeout(r, 80));
    releaseLockB();
    const deleteResultB = await txDeleteB.catch((e) => e);
    assert.equal(deleteResultB.status, 409);
    const progressResultB = await progressPromiseB;
    if (progressResultB instanceof Error) {
      throw progressResultB;
    }
    assert.equal(
      await db.videoProgress.count({ where: { lessonId: raceLessonB.id } }),
      1,
    );
    console.log('FL16: Case B done, starting Case C');

    const raceCourseC = await db.course.create({
      data: {
        title: 'Race C',
        authorId: instA.id,
        price: 0,
        status: 'DRAFT',
        isPublic: false,
      },
    });
    const c1 = await db.lesson.create({
      data: { courseId: raceCourseC.id, title: 'C1', order: 0 },
    });
    const c2 = await db.lesson.create({
      data: { courseId: raceCourseC.id, title: 'C2', order: 1 },
    });
    const [reorderResC, createResC] = await Promise.all([
      builderSvc
        .reorder(admin.id, raceCourseC.id, [c2.id, c1.id])
        .catch((e) => e),
      builderSvc.create(admin.id, raceCourseC.id, {
        title: 'C3',
        content: 'Body 3',
      }),
    ]);
    assert.ok(createResC.id);
    if (reorderResC instanceof Error) {
      assert.equal(reorderResC.status, 400);
    } else {
      assert.deepEqual(reorderResC.orderedIds, [c2.id, c1.id]);
    }
    const finalLessonsC = await db.lesson.findMany({
      where: { courseId: raceCourseC.id },
      orderBy: { order: 'asc' },
    });
    assert.equal(finalLessonsC.length, 3);
    console.log('FL16: Case C done, starting Case D');

    let releaseLockD;
    const lockHeldD = new Promise((r) => {
      releaseLockD = r;
    });
    let signalLockedD;
    const lockedReadyD = new Promise((r) => {
      signalLockedD = r;
    });
    const txRevokeD = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      signalLockedD();
      await lockHeldD;
      await tx.userRole.deleteMany({ where: { userId: editor.id } });
    });
    await lockedReadyD;
    const mutPromiseD = req()
      .patch(`/admin/courses/${raceCourseC.id}/status`)
      .set(authHeaders(editorToken))
      .send({ status: 'PUBLISHED' });
    await new Promise((r) => setTimeout(r, 80));
    releaseLockD();
    await txRevokeD;
    const mutResD = await mutPromiseD;
    assert.equal(mutResD.status, 403);

    console.log('FL16: starting D16-01..04 & safety verification');

    const emptyCourseRes = await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'D16 Readiness Course',
        description: 'Readiness desc',
        instructorId: instA.id,
        enrollmentMode: 'ASSIGNED_ONLY',
      })
      .expect(201);
    const d16Id = emptyCourseRes.body.id;

    await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'Direct Publish Empty',
        description: 'Desc',
        instructorId: instA.id,
        status: 'PUBLISHED',
      })
      .expect(400);

    await req()
      .patch(`/admin/courses/${d16Id}/status`)
      .set(authHeaders(adminToken))
      .send({ status: 'PUBLISHED' })
      .expect(400);

    await req()
      .patch(`/admin/courses/${d16Id}/status`)
      .set(authHeaders(adminToken))
      .send({ status: 'DRAFT', isPublic: true })
      .expect(400);

    const emptyChRes = await req()
      .post(`/admin/courses/${d16Id}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Empty Chapter', content: '<p>  </p>' })
      .expect(201);

    await req()
      .patch(`/admin/courses/${d16Id}/status`)
      .set(authHeaders(adminToken))
      .send({ status: 'PUBLISHED' })
      .expect(400);

    await req()
      .patch(`/admin/courses/${d16Id}/chapters/${emptyChRes.body.id}`)
      .set(authHeaders(adminToken))
      .send({ content: '<p>Ready content</p>' })
      .expect(200);

    const pubInternal = await req()
      .patch(`/admin/courses/${d16Id}/status`)
      .set(authHeaders(adminToken))
      .send({ status: 'PUBLISHED' })
      .expect(200);
    assert.equal(pubInternal.body.status, 'PUBLISHED');
    assert.equal(pubInternal.body.isPublic, false);
    assert.equal(pubInternal.body.enrollmentMode, 'ASSIGNED_ONLY');

    const pubCatalogBefore = await req()
      .get('/courses')
      .set('x-internal-api-key', internalKey)
      .expect(200);
    assert.equal(
      pubCatalogBefore.body.some((c) => c.id === d16Id),
      false,
    );

    await req()
      .patch(`/admin/courses/${d16Id}`)
      .set(authHeaders(adminToken))
      .send({ title: 'D16 Readiness Course Updated', status: 'PUBLISHED' })
      .expect(200);
    await req()
      .patch(`/courses/${d16Id}`)
      .set(authHeaders(instAToken))
      .send({ isPublished: true, title: 'D16 Legacy Alias Check' })
      .expect(200);
    const afterInternalPreserved = await db.course.findUniqueOrThrow({
      where: { id: d16Id },
    });
    assert.equal(afterInternalPreserved.isPublic, false);
    assert.equal(afterInternalPreserved.enrollmentMode, 'ASSIGNED_ONLY');

    const pubExplicit = await req()
      .patch(`/admin/courses/${d16Id}/status`)
      .set(authHeaders(adminToken))
      .send({ status: 'PUBLISHED', isPublic: true })
      .expect(200);
    assert.equal(pubExplicit.body.isPublic, true);
    assert.equal(pubExplicit.body.enrollmentMode, 'ASSIGNED_ONLY');

    await req()
      .post('/enrollments')
      .set(authHeaders(learnerToken))
      .send({ courseId: d16Id })
      .expect(403);

    const historicalZeroLesson = await db.course.create({
      data: {
        title: 'Historical Zero Lesson Published',
        authorId: instA.id,
        price: 0,
        status: 'PUBLISHED',
        isPublic: false,
      },
    });
    assert.equal(
      (await db.course.findUniqueOrThrow({ where: { id: historicalZeroLesson.id } })).status,
      'PUBLISHED',
    );

    const preassignedDraft = await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'Preassigned Draft',
        description: 'Desc',
        instructorId: instA.id,
        status: 'DRAFT',
      })
      .expect(201);
    await db.enrollment.create({
      data: { userId: learner.id, courseId: preassignedDraft.body.id },
    });
    const preDetail = await req()
      .get(`/admin/courses/${preassignedDraft.body.id}`)
      .set(authHeaders(adminToken))
      .expect(200);
    assert.equal(preDetail.body.structureProtected, false);
    const preCh = await req()
      .post(`/admin/courses/${preassignedDraft.body.id}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Preassigned Ch', content: 'Editable' })
      .expect(201);
    await req()
      .patch(`/admin/courses/${preassignedDraft.body.id}/chapters/${preCh.body.id}`)
      .set(authHeaders(adminToken))
      .send({ content: 'Updated Editable' })
      .expect(200);

    const protectedCourseRes = await req()
      .post('/admin/courses')
      .set(authHeaders(adminToken))
      .send({
        title: 'Protected Course',
        code: 'PROT-01',
        description: 'Protected desc',
        instructorId: instA.id,
      })
      .expect(201);
    const protId = protectedCourseRes.body.id;
    const protCh1 = await req()
      .post(`/admin/courses/${protId}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Prot Ch 1', content: 'Orig 1' })
      .expect(201);
    const protCh2 = await req()
      .post(`/admin/courses/${protId}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Prot Ch 2', content: 'Orig 2' })
      .expect(201);
    const protAssess = await db.assessment.create({
      data: { title: 'Prot Exam', status: 'PUBLISHED' },
    });
    const protLink = await req()
      .post(`/admin/assessments/${protAssess.id}/course-links`)
      .set(authHeaders(adminToken))
      .send({ courseId: protId, placement: 'POST_COURSE' })
      .expect(201);

    await req()
      .patch(`/admin/courses/${protId}/status`)
      .set(authHeaders(adminToken))
      .send({ status: 'PUBLISHED', isPublic: true })
      .expect(200);
    await db.enrollment.create({
      data: { userId: learner.id, courseId: protId, status: 'CANCELLED' },
    });

    const protDetail = await req()
      .get(`/admin/courses/${protId}`)
      .set(authHeaders(adminToken))
      .expect(200);
    assert.equal(protDetail.body.structureProtected, true);

    await req()
      .post(`/admin/courses/${protId}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Blocked', content: 'Blocked' })
      .expect(409);
    await req()
      .patch(`/admin/courses/${protId}/chapters/${protCh1.body.id}`)
      .set(authHeaders(adminToken))
      .send({ content: 'Mutated' })
      .expect(409);
    await req()
      .delete(`/admin/courses/${protId}/chapters/${protCh1.body.id}`)
      .set(authHeaders(adminToken))
      .expect(409);
    await req()
      .put(`/admin/courses/${protId}/chapters/reorder`)
      .set(authHeaders(adminToken))
      .send({ orderedIds: [protCh2.body.id, protCh1.body.id] })
      .expect(409);
    await req()
      .post(`/admin/courses/${protId}/chapters/import/commit`)
      .set(authHeaders(adminToken))
      .attach('file', csvValid, 'chapters.csv')
      .expect(409);
    await req()
      .post('/lessons')
      .set(authHeaders(adminToken))
      .send({ courseId: protId, title: 'Legacy Bypass', content: 'X' })
      .expect(409);
    await req()
      .patch(`/lessons/${protCh1.body.id}`)
      .set(authHeaders(adminToken))
      .send({ content: 'Legacy Mutate' })
      .expect(409);
    await req()
      .patch(`/admin/courses/${protId}/assessment-links/${protLink.body.id}`)
      .set(authHeaders(adminToken))
      .send({ requiredForCompletion: true })
      .expect(409);
    await req()
      .delete(`/admin/assessments/${protAssess.id}/course-links/${protLink.body.id}`)
      .set(authHeaders(adminToken))
      .expect(409);
    await req()
      .post(`/admin/courses/${protId}/homework/assignments`)
      .set(authHeaders(adminToken))
      .send({
        title: 'Blocked HW',
        prompt: 'HW',
        requiredForCompletion: true,
        status: 'PUBLISHED',
      })
      .expect(409);

    await req()
      .patch(`/admin/courses/${protId}/status`)
      .set(authHeaders(adminToken))
      .send({ status: 'DRAFT' })
      .expect(200);
    await req()
      .post(`/admin/courses/${protId}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'Still Blocked After Unpublish', content: 'X' })
      .expect(409);

    await req()
      .patch(`/admin/courses/${protId}`)
      .set(authHeaders(adminToken))
      .send({
        title: 'Protected Metadata OK',
        enrollmentMode: 'APPROVAL_REQUIRED',
        surveyTemplateId: activeSurvey.id,
        certificateTemplateId: activeCert.id,
      })
      .expect(200);

    const ownedKey = `${randomUUID()}.txt`;
    fs.writeFileSync(path.join(mediaDir, ownedKey), 'private course file');
    const ownedAsset = await db.mediaAsset.create({
      data: {
        originalName: 'owned.txt',
        storageDriver: 'local',
        storageKey: ownedKey,
        mimeType: 'text/plain',
        sizeBytes: 19n,
        category: 'MEDIA',
        ownerCourseId: protId,
      },
    });
    await db.lesson.update({
      where: { id: protCh1.body.id },
      data: { primaryMediaId: ownedAsset.id },
    });
    await db.homeworkAssignment.create({
      data: {
        courseId: protId,
        title: 'Custom HW',
        prompt: 'Custom prompt',
        status: 'PUBLISHED',
      },
    });

    const protDupRes = await req()
      .post(`/admin/courses/${protId}/duplicate`)
      .set(authHeaders(adminToken))
      .expect(201);
    assert.equal(protDupRes.body.status, 'DRAFT');
    assert.equal(protDupRes.body.isPublic, false);
    assert.equal(protDupRes.body.publishedAt, null);
    assert.equal(
      await db.courseAssessmentLink.count({ where: { courseId: protDupRes.body.id } }),
      0,
    );
    const dupHws = await db.homeworkAssignment.findMany({
      where: { courseId: protDupRes.body.id },
    });
    assert.equal(dupHws.length, 1);
    assert.equal(dupHws[0].assignmentKey, 'legacy-default');

    const dupCh1 = await db.lesson.findFirstOrThrow({
      where: { courseId: protDupRes.body.id, title: 'Prot Ch 1' },
    });
    assert.notEqual(dupCh1.primaryMediaId, ownedAsset.id);
    const clonedAsset = await db.mediaAsset.findUniqueOrThrow({
      where: { id: dupCh1.primaryMediaId },
    });
    assert.equal(clonedAsset.ownerCourseId, protDupRes.body.id);
    assert.equal(
      (await db.mediaAsset.findUniqueOrThrow({ where: { id: ownedAsset.id } }))
        .ownerCourseId,
      protId,
    );

    await req()
      .get(`/media/assets/${ownedAsset.id}`)
      .set(authHeaders(learnerToken))
      .expect(404);

    const foreignMediaCourse = await db.course.create({
      data: {
        title: 'Foreign Media Course',
        authorId: instA.id,
        price: 0,
        status: 'DRAFT',
        isPublic: false,
      },
    });
    await db.lesson.create({
      data: {
        courseId: foreignMediaCourse.id,
        title: 'Foreign Ref',
        primaryMediaId: ownedAsset.id,
        order: 0,
      },
    });
    await req()
      .post(`/admin/courses/${foreignMediaCourse.id}/duplicate`)
      .set(authHeaders(adminToken))
      .expect(409);

    await req()
      .post('/admin/courses/ai-wizard/outline')
      .set(authHeaders(creatorToken))
      .send({
        topic: 'Private Media Reject',
        difficulty: 'BEGINNER',
        primaryLanguage: 'vi',
        chapterCount: 1,
        mediaAssetIds: [ownedAsset.id],
      })
      .expect(404);

    const terminalReqCourse = await db.course.create({
      data: {
        title: 'Terminal Request Course',
        authorId: instA.id,
        price: 0,
        status: 'DRAFT',
        isPublic: false,
      },
    });
    await db.enrollmentRequest.create({
      data: {
        userId: learner.id,
        courseId: terminalReqCourse.id,
        status: 'REJECTED',
      },
    });
    await req()
      .delete(`/admin/courses/${terminalReqCourse.id}`)
      .set(authHeaders(adminToken))
      .expect(409);

    console.log('FL16: starting Case E (first enrollment vs structural edit)');
    const raceCourseE = await db.course.create({
      data: {
        title: 'Race E',
        authorId: instA.id,
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'PUBLIC',
      },
    });
    await db.lesson.create({
      data: { courseId: raceCourseE.id, title: 'E1', content: 'Body', order: 0 },
    });
    let releaseLockE;
    const lockHeldE = new Promise((r) => {
      releaseLockE = r;
    });
    let signalLockedE;
    const lockedReadyE = new Promise((r) => {
      signalLockedE = r;
    });
    const txStructE = db.$transaction(async (tx) => {
      await lockAcademicCourse(tx, raceCourseE.id);
      signalLockedE();
      await lockHeldE;
      return tx.lesson.create({
        data: { courseId: raceCourseE.id, title: 'E2', content: 'Body 2', order: 1 },
      });
    });
    await lockedReadyE;
    const enrollPromiseE = enrollmentsSvc
      .enroll(learner.id, raceCourseE.id)
      .catch((e) => e);
    await new Promise((r) => setTimeout(r, 80));
    releaseLockE();
    await txStructE;
    const enrollResE = await enrollPromiseE;
    assert.equal(enrollResE.courseId, raceCourseE.id);
    await req()
      .post(`/admin/courses/${raceCourseE.id}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'E3', content: 'Blocked' })
      .expect(409);

    console.log('FL16: starting Case F (structural edit vs first learning activity)');
    const raceCourseF = await db.course.create({
      data: {
        title: 'Race F',
        authorId: instA.id,
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const raceLessonF = await db.lesson.create({
      data: {
        courseId: raceCourseF.id,
        title: 'F1',
        content: 'Body',
        order: 0,
        minReadMinutes: 1,
      },
    });
    await db.enrollment.create({
      data: { userId: learner.id, courseId: raceCourseF.id, status: 'ACTIVE' },
    });
    let releaseLockF;
    const lockHeldF = new Promise((r) => {
      releaseLockF = r;
    });
    let signalLockedF;
    const lockedReadyF = new Promise((r) => {
      signalLockedF = r;
    });
    const txProgressF = db.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT e."id" FROM "Enrollment" e
        JOIN "Course" c ON c."id" = e."courseId"
        WHERE e."userId" = ${learner.id} AND e."courseId" = ${raceCourseF.id}
        FOR UPDATE OF e FOR SHARE OF c
      `;
      signalLockedF();
      await lockHeldF;
      return tx.videoProgress.create({
        data: {
          userId: learner.id,
          courseId: raceCourseF.id,
          lessonId: raceLessonF.id,
          watchTime: 60,
          completed: true,
        },
      });
    });
    await lockedReadyF;
    const structPromiseF = req()
      .post(`/admin/courses/${raceCourseF.id}/chapters`)
      .set(authHeaders(adminToken))
      .send({ title: 'F2', content: 'Blocked' });
    await new Promise((r) => setTimeout(r, 80));
    releaseLockF();
    await txProgressF;
    const structResF = await structPromiseF;
    assert.equal(structResF.status, 409);

    console.log('FL16: starting Case G (protected mutation vs permission revocation)');
    const editor2 = await db.user.create({
      data: {
        username: 'fl16-editor-2',
        email: 'fl16-editor-2@example.test',
        password: 'x',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'learner',
            active: true,
          },
        },
        userRoles: { create: { roleId: editorRole.id } },
      },
    });
    const editor2Token = await signSessionToken(db, jwt, { sub: editor2.id });
    let releaseLockG;
    const lockHeldG = new Promise((r) => {
      releaseLockG = r;
    });
    let signalLockedG;
    const lockedReadyG = new Promise((r) => {
      signalLockedG = r;
    });
    const txRevokeG = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      signalLockedG();
      await lockHeldG;
      await tx.userRole.deleteMany({ where: { userId: editor2.id } });
    });
    await lockedReadyG;
    const mutPromiseG = req()
      .post(`/admin/courses/${preassignedDraft.body.id}/chapters`)
      .set(authHeaders(editor2Token))
      .send({ title: 'Revoked', content: 'Should 403' });
    await new Promise((r) => setTimeout(r, 80));
    releaseLockG();
    await txRevokeG;
    const mutResG = await mutPromiseG;
    assert.equal(mutResG.status, 403);

    console.log('ALL FL-16 VERIFICATION CHECKS PASSED');
  } finally {
    global.fetch = originalFetch;
    fs.rmSync(mediaDir, { recursive: true, force: true });
    try {
      await db.$executeRawUnsafe(
        `DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`,
      );
    } finally {
      await app?.close();
      await db.$disconnect();
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
