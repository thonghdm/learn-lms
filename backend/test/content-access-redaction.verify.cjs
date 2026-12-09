/**
 * Isolated PostgreSQL verification for Gói 2 (Content access & redaction):
 * - GET /courses/:id redacts content/videoUrl/media/attachments for guests, unenrolled users, and locked chapters
 * - GET /lessons & GET /lessons/:id enforce enrollment & prerequisite gates
 * - GET /progress/course/:courseId/videos does not leak lesson content/videoUrl
 * - Admin viewer retains full access
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/content-access-redaction.verify.cjs
 */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL verification.');
}

const schemaName = `e2e_access_${randomBytes(6).toString('hex')}`;
const parsedUrl = new URL(baseUrl);
parsedUrl.searchParams.set('schema', schemaName);
const databaseUrl = parsedUrl.toString();

const prismaCli = require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] });
execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  cwd: BACKEND_ROOT,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: 'pipe',
});

const { PrismaService } = require(path.join(BACKEND_ROOT, 'dist/prisma/prisma.service'));
const { CoursesService } = require(path.join(BACKEND_ROOT, 'dist/courses/courses.service'));
const { LessonsService } = require(path.join(BACKEND_ROOT, 'dist/lessons/lessons.service'));
const { CourseCompletionService } = require(path.join(
  BACKEND_ROOT,
  'dist/progress/course-completion.service',
));
const ProgressService = require(path.join(
  BACKEND_ROOT,
  'dist/progress/progress.service',
)).default;

async function expectStatus(fn, expectedStatus, label) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected HTTP ${expectedStatus} for: ${label}`);
  assert.equal(
    caught.status,
    expectedStatus,
    `Expected HTTP ${expectedStatus} for: ${label}, got ${caught.status}`,
  );
}

async function run() {
  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();

  const coursesService = new CoursesService(db);
  const lessonsService = new LessonsService(db);
  const progressService = new ProgressService(db, new CourseCompletionService());

  let checks = 0;
  const pass = (label) => {
    checks++;
    console.log(`  [PASS] ${label}`);
  };

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: JSON.stringify(['certifications']),
      },
    });

    const admin = await db.user.create({
      data: {
        username: 'admin_access',
        email: 'admin_access@test.invalid',
        password: 'hash',
        role: 'admin',
      },
    });
    const learner = await db.user.create({
      data: {
        username: 'learner_access',
        email: 'learner_access@test.invalid',
        password: 'hash',
        role: 'user',
      },
    });
    const unenrolled = await db.user.create({
      data: {
        username: 'guest_access',
        email: 'guest_access@test.invalid',
        password: 'hash',
        role: 'user',
      },
    });

    const course = await db.course.create({
      data: {
        title: 'Protected Course',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        organizationId: 'default-academic',
        authorId: admin.id,
      },
    });

    const lesson1 = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'Chapter 1',
        order: 1,
        content: '<p>Secret Chapter 1 content</p>',
        videoUrl: 'https://video.example.com/ch1.mp4',
        minReadMinutes: 5,
      },
    });
    const lesson2 = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'Chapter 2',
        order: 2,
        content: '<p>Secret Chapter 2 content</p>',
        videoUrl: 'https://video.example.com/ch2.mp4',
        minReadMinutes: 10,
      },
    });

    const preExam = await db.assessment.create({
      data: {
        title: 'Pre Exam',
        status: 'PUBLISHED',
        visibility: 'ASSIGNED_ONLY',
        graded: true,
        passScore: 100,
        createdById: admin.id,
      },
    });
    const ch1Exam = await db.assessment.create({
      data: {
        title: 'Ch1 Exam',
        status: 'PUBLISHED',
        visibility: 'ASSIGNED_ONLY',
        graded: true,
        passScore: 100,
        createdById: admin.id,
      },
    });
    await db.courseAssessmentLink.createMany({
      data: [
        {
          courseId: course.id,
          assessmentId: preExam.id,
          placement: 'PRE_COURSE',
          requiredForCompletion: true,
        },
        {
          courseId: course.id,
          assessmentId: ch1Exam.id,
          chapterId: lesson1.id,
          placement: 'CHAPTER',
          requiredForCompletion: true,
        },
      ],
    });

    await db.enrollment.create({
      data: { userId: learner.id, courseId: course.id, status: 'active' },
    });

    // 1) Guest on GET /courses/:id -> metadata visible, content/videoUrl redacted
    const guestCourse = await coursesService.findOne(course.id, null);
    assert.equal(guestCourse.lessons.length, 2);
    for (const l of guestCourse.lessons) {
      assert.equal(l.locked, true);
      assert.equal(l.hasVideo, true);
      assert.equal(l.content, null);
      assert.equal(l.videoUrl, null);
      assert.equal(l.primaryMedia, null);
      assert.deepEqual(l.attachments, []);
    }
    pass('Guest GET /courses/:id exposes syllabus metadata & hasVideo, redacts all content/videoUrl');

    // 2) Unenrolled user on GET /lessons/:id -> 403
    await expectStatus(
      () => lessonsService.findOne(lesson1.id, null),
      403,
      'Guest GET /lessons/:id',
    );
    await expectStatus(
      () => lessonsService.findOne(lesson1.id, { id: unenrolled.id, role: 'user' }),
      403,
      'Unenrolled GET /lessons/:id',
    );
    pass('Guest and unenrolled user blocked (403) on GET /lessons/:id');

    // 3) Enrolled learner BEFORE PRE_COURSE -> all chapters redacted on /courses/:id & /lessons, 403 on /lessons/:id
    const learnerBeforePre = await coursesService.findOne(course.id, {
      id: learner.id,
      role: 'user',
    });
    assert.equal(learnerBeforePre.lessons[0].locked, true);
    assert.equal(learnerBeforePre.lessons[0].content, null);
    assert.equal(learnerBeforePre.lessons[1].locked, true);
    assert.equal(learnerBeforePre.lessons[1].content, null);
    await expectStatus(
      () => lessonsService.findOne(lesson1.id, { id: learner.id, role: 'user' }),
      403,
      'Enrolled learner GET /lessons/:id before PRE_COURSE',
    );
    pass('Enrolled learner before PRE_COURSE sees redacted chapters and gets 403 on GET /lessons/:id');

    // 4) Learner passes PRE_COURSE -> Ch1 unlocked, Ch2 still redacted & 403
    await db.assessmentAttempt.create({
      data: {
        assessmentId: preExam.id,
        userId: learner.id,
        answersJson: {},
        score: 1,
        maxScore: 1,
        passed: true,
      },
    });
    const learnerAfterPre = await coursesService.findOne(course.id, {
      id: learner.id,
      role: 'user',
    });
    assert.equal(learnerAfterPre.lessons[0].locked, false);
    assert.equal(learnerAfterPre.lessons[0].content, '<p>Secret Chapter 1 content</p>');
    assert.equal(learnerAfterPre.lessons[0].videoUrl, 'https://video.example.com/ch1.mp4');
    assert.equal(learnerAfterPre.lessons[1].locked, true);
    assert.equal(learnerAfterPre.lessons[1].content, null);
    assert.equal(learnerAfterPre.lessons[1].videoUrl, null);

    const ch1Direct = await lessonsService.findOne(lesson1.id, {
      id: learner.id,
      role: 'user',
    });
    assert.equal(ch1Direct.content, '<p>Secret Chapter 1 content</p>');
    await expectStatus(
      () => lessonsService.findOne(lesson2.id, { id: learner.id, role: 'user' }),
      403,
      'Enrolled learner GET /lessons/:id for locked Ch2',
    );
    const listLessons = await lessonsService.findAll(course.id, {
      id: learner.id,
      role: 'user',
    });
    assert.equal(listLessons[0].locked, false);
    assert.equal(listLessons[1].locked, true);
    assert.equal(listLessons[1].content, null);
    pass('After PRE_COURSE: Ch1 unlocked on /courses/:id & /lessons/:id, Ch2 remains redacted & 403');

    // 5) GET /progress/course/:courseId/videos does NOT leak content or videoUrl
    const progressData = await progressService.getCourseVideosProgress(learner.id, course.id);
    for (const l of progressData.lessons) {
      assert.equal('content' in l, false, 'progress endpoint must not include content');
      assert.equal('videoUrl' in l, false, 'progress endpoint must not include videoUrl');
    }
    pass('GET /progress/course/:courseId/videos strips content and videoUrl');

    // 6) Admin viewer gets full unlocked access
    const adminCourse = await coursesService.findOne(course.id, {
      id: admin.id,
      role: 'admin',
    });
    assert.equal(adminCourse.lessons[1].locked, false);
    assert.equal(adminCourse.lessons[1].content, '<p>Secret Chapter 2 content</p>');
    const adminLesson2 = await lessonsService.findOne(lesson2.id, {
      id: admin.id,
      role: 'admin',
    });
    assert.equal(adminLesson2.content, '<p>Secret Chapter 2 content</p>');
    pass('Admin retains full access to /courses/:id and /lessons/:id');

    console.log(`\nALL ${checks} GÓI 2 CHECKS PASSED (schema: ${schemaName})`);
  } finally {
    try {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
